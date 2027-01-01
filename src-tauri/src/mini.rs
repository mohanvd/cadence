//! The mini player: this window, small, above the others and in a corner.
//!
//! It is the same window and never a second one, so nothing that is playing
//! has to be handed over, and nothing stops for a moment on the way.

use std::sync::Mutex;

use serde::Deserialize;
use tauri::{LogicalSize, PhysicalPosition, PhysicalSize, WebviewWindow};

/// How far from the edges of the screen it opens.
const MARGIN: f64 = 16.0;

/// How small a film can be made by dragging an edge.
const LEAST_FILM: LogicalSize<f64> = LogicalSize::new(256.0, 144.0);

/// What the window was before, for the way back.
struct Before {
    size: PhysicalSize<u32>,
    position: PhysicalPosition<i32>,
    maximised: bool,
}

#[derive(Default)]
pub struct Mini {
    before: Mutex<Option<Before>>,
    /// Where it was left the last time, by its bottom right corner.
    corner: Mutex<Option<PhysicalPosition<i32>>>,
}

#[derive(Deserialize)]
pub struct Shape {
    width: f64,
    height: f64,
    /// A film can be made larger. The music shapes are drawn at one size.
    resizable: bool,
}

/// A rectangle on the desktop, in real pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Area {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Area {
    fn of(position: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Self {
        Self {
            x: position.x,
            y: position.y,
            width: size.width as i32,
            height: size.height as i32,
        }
    }

    fn corner(self) -> (i32, i32) {
        (self.x + self.width, self.y + self.height)
    }

    fn meets(self, other: Self) -> bool {
        let ((right, bottom), (other_right, other_bottom)) = (self.corner(), other.corner());
        self.x < other_right && other.x < right && self.y < other_bottom && other.y < bottom
    }
}

/// Where a window of this size goes to have its bottom right corner at
/// `corner`, moved as little as it takes to be wholly on the screen.
fn placed(corner: (i32, i32), width: i32, height: i32, screen: Area) -> (i32, i32) {
    let (right, bottom) = screen.corner();
    (
        (corner.0 - width).min(right - width).max(screen.x),
        (corner.1 - height).min(bottom - height).max(screen.y),
    )
}

/// Become the mini player, change its shape, or with no shape go back.
#[tauri::command]
pub fn mini_player(
    window: WebviewWindow,
    state: tauri::State<'_, Mini>,
    shape: Option<Shape>,
) -> Result<(), String> {
    match shape {
        Some(shape) => shrink(&window, &state, &shape),
        None => restore(&window, &state),
    }
    .map_err(|err| format!("The window could not change size: {err}"))
}

fn shrink(window: &WebviewWindow, state: &Mini, shape: &Shape) -> tauri::Result<()> {
    let mut before = state.before.lock().unwrap_or_else(|held| held.into_inner());
    let already = before.is_some();
    if !already {
        let maximised = window.is_maximized()?;
        // Measured after, or the way back would be to the size of the screen.
        if maximised {
            window.unmaximize()?;
        }
        *before = Some(Before {
            size: window.inner_size()?,
            position: window.outer_position()?,
            maximised,
        });
    }

    let now = Area::of(window.outer_position()?, window.outer_size()?);
    let scale = window.scale_factor()?;
    let mut size = LogicalSize::new(shape.width, shape.height).to_physical::<i32>(scale);
    // Windows counts the invisible edges the window is resized by as part of it.
    let inner = window.inner_size()?;
    size.width += now.width - inner.width as i32;
    size.height += now.height - inner.height as i32;
    let screen = window.current_monitor()?.map(|monitor| {
        let area = monitor.work_area();
        Area::of(area.position, area.size)
    });

    let spot = screen.filter(|screen| now.meets(*screen)).map(|screen| {
        let corner = if already {
            now.corner()
        } else {
            let last = *state.corner.lock().unwrap_or_else(|held| held.into_inner());
            last.map(|corner| (corner.x, corner.y)).unwrap_or_else(|| {
                let margin = (MARGIN * scale).round() as i32;
                let (right, bottom) = screen.corner();
                (right - margin, bottom - margin)
            })
        };
        placed(corner, size.width, size.height, screen)
    });

    window.set_min_size(shape.resizable.then_some(LEAST_FILM))?;
    window.set_size(LogicalSize::new(shape.width, shape.height))?;
    if let Some((x, y)) = spot {
        window.set_position(PhysicalPosition::new(x, y))?;
    }
    window.set_resizable(shape.resizable)?;
    // Dragged to the top of the screen it would otherwise fill it.
    window.set_maximizable(false)?;
    window.set_always_on_top(true)
}

fn restore(window: &WebviewWindow, state: &Mini) -> tauri::Result<()> {
    let Some(before) = state
        .before
        .lock()
        .unwrap_or_else(|held| held.into_inner())
        .take()
    else {
        return Ok(());
    };

    let (x, y) = Area::of(window.outer_position()?, window.outer_size()?).corner();
    *state.corner.lock().unwrap_or_else(|held| held.into_inner()) =
        Some(PhysicalPosition::new(x, y));

    window.set_always_on_top(false)?;
    window.set_resizable(true)?;
    window.set_maximizable(true)?;
    window.set_position(before.position)?;
    window.set_size(before.size)?;
    window.set_min_size(least(window))?;
    if before.maximised {
        window.maximize()?;
    }
    Ok(())
}

/// The least the whole window may be, which tauri.conf.json already says.
fn least(window: &WebviewWindow) -> Option<LogicalSize<f64>> {
    use tauri::Manager;
    let windows = &window.config().app.windows;
    let config = windows
        .iter()
        .find(|config| config.label == window.label())?;
    Some(LogicalSize::new(config.min_width?, config.min_height?))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = Area {
        x: 0,
        y: 0,
        width: 1920,
        height: 1040,
    };

    #[test]
    fn it_sits_by_its_bottom_right_corner() {
        assert_eq!(placed((1904, 1024), 480, 270, SCREEN), (1424, 754));
        // A taller shape grows upwards from the same corner.
        assert_eq!(placed((1904, 1024), 280, 390, SCREEN), (1624, 634));
    }

    #[test]
    fn it_never_hangs_off_the_screen() {
        assert_eq!(placed((3000, 2000), 480, 270, SCREEN), (1440, 770));
        assert_eq!(placed((100, 50), 480, 270, SCREEN), (0, 0));
        let left = Area { x: -1920, ..SCREEN };
        assert_eq!(placed((-1900, 500), 480, 270, left), (-1920, 230));
    }

    #[test]
    fn a_window_on_no_screen_meets_none() {
        assert!(Area { x: 1900, ..SCREEN }.meets(SCREEN));
        assert!(!Area { x: 1920, ..SCREEN }.meets(SCREEN));
        assert!(!Area { x: -4000, ..SCREEN }.meets(SCREEN));
    }
}
