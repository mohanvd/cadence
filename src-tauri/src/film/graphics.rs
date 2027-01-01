//! Which graphics chip draws the film, and how carefully.
//!
//! A laptop with two chips shows its screen through the small one. That one
//! draws an ordinary film without trouble, and while it does the strong one is
//! asleep, which on a battery is the difference between a long lecture and half
//! of it. A 4K or HDR film is another matter: a frame of it takes the small chip
//! longer to draw than it is on the screen for. So those go to the strong chip
//! while there is a cable in, and are drawn more simply when there is not.

use std::ffi::c_void;

use libloading::Library;
use windows::core::{Interface, GUID, HRESULT};
use windows::Win32::Foundation::{HMODULE, LUID};
use windows::Win32::Graphics::DXCore::{IDXCoreAdapter, IDXCoreAdapterFactory, IsIntegrated};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_UNKNOWN;
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, D3D11_CREATE_DEVICE_FLAG, D3D11_FEATURE_D3D11_OPTIONS2,
    D3D11_FEATURE_DATA_D3D11_OPTIONS2, D3D11_SDK_VERSION,
};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIAdapter1, IDXGIFactory6, DXGI_ADAPTER_FLAG_SOFTWARE,
    DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
};
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTONEAREST};
use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

/// More pixels than this is a 4K film, the ones cropped to a cinema shape too.
const MANY_PIXELS: f64 = 5_500_000.0;

#[derive(Debug, Clone, PartialEq)]
struct Chip {
    name: String,
    /// Borrows the computer's memory, which is what a built-in chip does.
    built_in: bool,
    /// The screen Terso is on is plugged into it.
    shows_us: bool,
}

/// How a film is to be drawn.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Drawing {
    /// By its name. None leaves it to Windows.
    pub chip: Option<String>,
    /// The chip is a small one, so a heavy film is drawn more simply.
    pub sparing: bool,
}

/// For a film in this window, on the computer as it is now.
pub fn choose(window: isize, heavy: bool) -> Drawing {
    decide(
        &chips(window).unwrap_or_default(),
        heavy,
        heavy && on_battery(),
    )
}

/// The chips come with the one Windows thinks fastest first.
fn decide(chips: &[Chip], heavy: bool, on_battery: bool) -> Drawing {
    let strong = chips.iter().find(|chip| !chip.built_in);
    let small = chips.iter().find(|chip| chip.built_in);
    /* A picture drawn on one chip and shown by the other is copied between them,
    and the strong one is awake for its screen already. */
    let showing = chips.iter().find(|chip| chip.shows_us && !chip.built_in);
    let wanted = if heavy && !on_battery { strong } else { small };
    let chip = showing.or(wanted).or(small).or(strong);
    Drawing {
        chip: chip.map(|chip| chip.name.clone()),
        sparing: chip.is_none_or(|chip| chip.built_in),
    }
}

/// Whether a small chip needs this film drawn more simply. The curve is by
/// libmpv's name for it or by FFmpeg's.
pub fn heavy(width: f64, height: f64, curve: &str) -> bool {
    width * height > MANY_PIXELS || matches!(curve, "pq" | "hlg" | "smpte2084" | "arib-std-b67")
}

fn on_battery() -> bool {
    let mut power = SYSTEM_POWER_STATUS::default();
    // SAFETY: writes one SYSTEM_POWER_STATUS. 0 is "no cable", and a computer
    // that cannot say is one without a battery.
    unsafe { GetSystemPowerStatus(&mut power) != 0 && power.ACLineStatus == 0 }
}

fn chips(window: isize) -> windows::core::Result<Vec<Chip>> {
    let mut found = Vec::new();
    let registry = Registry::open();
    // SAFETY: plain calls into DXGI, each on an object the one before returned.
    unsafe {
        let screen = MonitorFromWindow(window as HWND, MONITOR_DEFAULTTONEAREST);
        let factory: IDXGIFactory6 = CreateDXGIFactory1()?;
        // Fails when there are no more.
        for index in 0.. {
            let Ok(adapter) = factory.EnumAdapterByGpuPreference::<IDXGIAdapter1>(
                index,
                DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
            ) else {
                break;
            };
            let about = adapter.GetDesc1()?;
            // Windows' own, which draws without any chip.
            if about.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let end = about.Description.iter().position(|&unit| unit == 0);
            let shows_us = (0..)
                .map_while(|output| adapter.EnumOutputs(output).ok())
                .filter_map(|output| output.GetDesc().ok())
                .any(|output| output.Monitor.0 == screen);
            found.push(Chip {
                name: String::from_utf16_lossy(
                    &about.Description[..end.unwrap_or(about.Description.len())],
                ),
                // One that will not say is not trusted with the film.
                built_in: registry
                    .as_ref()
                    .and_then(|registry| registry.built_in(about.AdapterLuid))
                    .or_else(|| shares_memory(&adapter).ok())
                    .unwrap_or(true),
                shows_us,
            });
        }
    }
    Ok(found)
}

/// Windows' list of chips, which says what a chip is without waking it up.
///
/// Opened by name, because it came with Windows 10 2004, and a program that
/// asks for it outright does not start on anything older.
struct Registry {
    factory: IDXCoreAdapterFactory,
    _library: Library,
}

impl Registry {
    fn open() -> Option<Self> {
        type Create = unsafe extern "system" fn(*const GUID, *mut *mut c_void) -> HRESULT;
        // SAFETY: the signature is the one in dxcore_interface.h, and the object
        // it writes is owned from there on.
        unsafe {
            let library: Library = libloading::os::windows::Library::load_with_flags(
                "dxcore.dll",
                libloading::os::windows::LOAD_LIBRARY_SEARCH_SYSTEM32,
            )
            .ok()?
            .into();
            let mut raw = std::ptr::null_mut();
            {
                let create = library
                    .get::<Create>(b"DXCoreCreateAdapterFactory\0")
                    .ok()?;
                create(&IDXCoreAdapterFactory::IID, &mut raw).ok().ok()?;
            }
            (!raw.is_null()).then(|| Self {
                factory: IDXCoreAdapterFactory::from_raw(raw),
                _library: library,
            })
        }
    }

    fn built_in(&self, chip: LUID) -> Option<bool> {
        let mut answer = false;
        // SAFETY: the property is one byte, a C++ bool, and so is the answer.
        unsafe {
            let adapter: IDXCoreAdapter = self.factory.GetAdapterByLuid(&chip).ok()?;
            adapter
                .GetProperty(IsIntegrated, 1, (&raw mut answer).cast())
                .ok()?;
        }
        Some(answer)
    }
}

/// The same question on an older Windows, where the chip has to be asked.
fn shares_memory(adapter: &IDXGIAdapter1) -> windows::core::Result<bool> {
    let mut device: Option<ID3D11Device> = None;
    let mut about = D3D11_FEATURE_DATA_D3D11_OPTIONS2::default();
    // SAFETY: the pointers are to the two locals above, and the size is theirs.
    unsafe {
        D3D11CreateDevice(
            adapter,
            D3D_DRIVER_TYPE_UNKNOWN,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_FLAG(0),
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            None,
        )?;
        if let Some(device) = device {
            device.CheckFeatureSupport(
                D3D11_FEATURE_D3D11_OPTIONS2,
                (&raw mut about).cast(),
                std::mem::size_of_val(&about) as u32,
            )?;
        }
    }
    Ok(about.UnifiedMemoryArchitecture.as_bool())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chip(name: &str, built_in: bool) -> Chip {
        Chip {
            name: name.into(),
            built_in,
            shows_us: false,
        }
    }

    /// The screen is on the small one, as in most laptops.
    fn laptop() -> Vec<Chip> {
        let mut chips = vec![chip("RTX", false), chip("UHD", true)];
        chips[1].shows_us = true;
        chips
    }

    fn on(chip: &str, sparing: bool) -> Drawing {
        Drawing {
            chip: Some(chip.into()),
            sparing,
        }
    }

    #[test]
    fn an_ordinary_film_never_wakes_the_strong_chip() {
        assert_eq!(decide(&laptop(), false, false), on("UHD", true));
        assert_eq!(decide(&laptop(), false, true), on("UHD", true));
    }

    #[test]
    fn a_heavy_film_goes_to_the_strong_chip_while_plugged_in() {
        assert_eq!(decide(&laptop(), true, false), on("RTX", false));
        assert_eq!(decide(&laptop(), true, true), on("UHD", true));
    }

    #[test]
    fn a_screen_on_the_strong_chip_is_drawn_by_it() {
        let mut chips = laptop();
        chips[0].shows_us = true;
        chips[1].shows_us = false;
        for (heavy, battery) in [(false, false), (false, true), (true, true)] {
            assert_eq!(decide(&chips, heavy, battery), on("RTX", false));
        }
    }

    #[test]
    fn one_chip_does_everything() {
        let (small, strong) = ([chip("UHD", true)], [chip("RTX", false)]);
        assert_eq!(decide(&small, true, false), on("UHD", true));
        assert_eq!(decide(&strong, false, true), on("RTX", false));
        let nobody = Drawing {
            chip: None,
            sparing: true,
        };
        assert_eq!(decide(&[], true, false), nobody);
    }

    #[test]
    fn four_k_and_hdr_are_heavy() {
        assert!(heavy(3840.0, 2160.0, "bt.1886"));
        assert!(heavy(3840.0, 1600.0, "bt.1886"));
        assert!(heavy(1280.0, 720.0, "pq"));
        assert!(heavy(1920.0, 1080.0, "arib-std-b67"));
        assert!(heavy(0.0, 0.0, "smpte2084"));
        assert!(!heavy(1920.0, 1080.0, "bt709"));
        assert!(!heavy(2560.0, 1440.0, "srgb"));
    }

    /// This computer's own chips, to read rather than to check.
    #[test]
    #[ignore = "says what is in this computer"]
    fn which_chips_are_here() {
        println!("{:?} on battery: {}", chips(0), on_battery());
    }
}
