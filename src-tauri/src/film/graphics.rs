//! Which graphics chip draws the film, and how carefully.
//!
//! A laptop with two chips shows its screen through the small one, and libmpv
//! left to itself draws there too. That chip takes longer over one frame of a
//! 4K HDR film than the frame is on the screen for, so frames are dropped while
//! the other chip sits idle. So the strong one is asked for by name. A machine
//! with only a small one draws the heavy films more simply instead.

use windows::Win32::Foundation::HMODULE;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_UNKNOWN;
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, D3D11_CREATE_DEVICE_FLAG, D3D11_FEATURE_D3D11_OPTIONS2,
    D3D11_FEATURE_DATA_D3D11_OPTIONS2, D3D11_SDK_VERSION,
};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIAdapter1, IDXGIFactory6, DXGI_ADAPTER_FLAG_SOFTWARE,
    DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
};

/// More pixels than this is a 4K film, the ones cropped to a cinema shape too.
const MANY_PIXELS: f64 = 5_500_000.0;

#[derive(Debug, Clone, PartialEq)]
struct Chip {
    name: String,
    /// Borrows the computer's memory, which is what a built-in chip does.
    built_in: bool,
}

/// The chip with memory of its own, when there is one.
pub fn strong_chip() -> Option<String> {
    strongest(chips().unwrap_or_default())
}

/// The first is the one Windows thinks fastest.
fn strongest(chips: Vec<Chip>) -> Option<String> {
    chips
        .into_iter()
        .find(|chip| !chip.built_in)
        .map(|chip| chip.name)
}

/// Whether a small chip needs this film drawn more simply.
pub fn heavy(width: f64, height: f64, gamma: &str) -> bool {
    width * height > MANY_PIXELS || matches!(gamma, "pq" | "hlg")
}

fn chips() -> windows::core::Result<Vec<Chip>> {
    let mut found = Vec::new();
    // SAFETY: plain calls into DXGI, each on an object the one before returned.
    unsafe {
        let factory: IDXGIFactory6 = CreateDXGIFactory1()?;
        // Fails when there are no more.
        while let Ok(adapter) = factory.EnumAdapterByGpuPreference::<IDXGIAdapter1>(
            found.len() as u32,
            DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
        ) {
            let about = adapter.GetDesc1()?;
            let end = about.Description.iter().position(|&unit| unit == 0);
            let software = about.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0;
            found.push(Chip {
                name: String::from_utf16_lossy(
                    &about.Description[..end.unwrap_or(about.Description.len())],
                ),
                // One that will not say is not trusted with the film.
                built_in: software || shares_memory(&adapter).unwrap_or(true),
            });
        }
    }
    Ok(found)
}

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
        }
    }

    #[test]
    fn the_chip_with_its_own_memory_draws() {
        let laptop = vec![chip("RTX", false), chip("UHD", true)];
        assert_eq!(strongest(laptop).as_deref(), Some("RTX"));
        // Windows can be told to prefer the small one. It is still the small one.
        let turned = vec![chip("UHD", true), chip("RTX", false)];
        assert_eq!(strongest(turned).as_deref(), Some("RTX"));
    }

    #[test]
    fn a_machine_with_only_a_small_chip_has_no_strong_one() {
        assert_eq!(strongest(vec![chip("UHD", true)]), None);
        assert_eq!(strongest(Vec::new()), None);
    }

    #[test]
    fn four_k_and_hdr_are_heavy() {
        assert!(heavy(3840.0, 2160.0, "bt.1886"));
        assert!(heavy(3840.0, 1600.0, "bt.1886"));
        assert!(heavy(1280.0, 720.0, "pq"));
        assert!(heavy(1920.0, 1080.0, "hlg"));
        assert!(!heavy(1920.0, 1080.0, "bt.1886"));
        assert!(!heavy(2560.0, 1440.0, "srgb"));
    }
}
