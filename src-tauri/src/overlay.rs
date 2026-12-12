// Moduł udostępnia RTSS przezroczystą powierzchnię Direct3D nad widokiem WebView2.
use std::{cell::RefCell, ptr::null};
use windows::{
    core::{w, Result},
    Win32::{
        Foundation::{CloseHandle, COLORREF, HWND, RECT},
        Graphics::Direct3D9::*,
        System::Memory::{OpenFileMappingW, FILE_MAP_READ},
        UI::WindowsAndMessaging::*,
    },
};

const KEY: u32 = 0xff00ff;
const TIMER: usize = 1;
const INTERVAL_MS: u32 = 100;

thread_local! {
    static OVERLAY: RefCell<Option<Overlay>> = const { RefCell::new(None) };
}

pub fn stop() {
    // Direct3D musi zwolnić urządzenie, zanim Windows zniszczy okno nadrzędne.
    OVERLAY.take();
}

pub fn configure(window: &tauri::WebviewWindow, enabled: bool) {
    let owner = window.clone();
    let _ = window.run_on_main_thread(move || {
        OVERLAY.with_borrow_mut(|current| {
            if !enabled {
                *current = None;
            } else if current.is_none() {
                *current = owner.hwnd().ok().and_then(|hwnd| Overlay::new(hwnd).ok());
            }
        });
    });
}

struct Overlay {
    parent: HWND,
    layer: HWND,
    device: Option<IDirect3DDevice9>,
    size: RECT,
}

impl Overlay {
    fn new(parent: HWND) -> Result<Self> {
        // Okno i urządzenie żyją wyłącznie na wątku okna gry.
        unsafe {
            let server = OpenFileMappingW(FILE_MAP_READ.0, false, w!("RTSSSharedMemoryV2"))?;
            CloseHandle(server)?;
            let layer = CreateWindowExW(
                WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE,
                w!("STATIC"),
                None,
                WS_CHILD | WS_DISABLED,
                0,
                0,
                0,
                0,
                Some(parent),
                None,
                None,
                None,
            )?;
            let overlay = Self {
                parent,
                layer,
                device: None,
                size: RECT::default(),
            };
            SetLayeredWindowAttributes(layer, COLORREF(KEY), 255, LWA_COLORKEY)?;
            if SetTimer(Some(layer), TIMER, INTERVAL_MS, Some(tick)) == 0 {
                return Err(windows::core::Error::from_thread());
            }
            Ok(overlay)
        }
    }

    fn render(&mut self) -> Result<()> {
        unsafe {
            if IsIconic(self.parent).as_bool() || GetForegroundWindow() != self.parent {
                let _ = ShowWindow(self.layer, SW_HIDE);
                return Ok(());
            }
            let mut size = RECT::default();
            GetClientRect(self.parent, &mut size)?;
            if size.right == 0 || size.bottom == 0 {
                return Ok(());
            }
            if size != self.size {
                SetWindowPos(
                    self.layer,
                    Some(HWND_TOP),
                    0,
                    0,
                    size.right,
                    size.bottom,
                    SWP_NOACTIVATE,
                )?;
                let mut params = D3DPRESENT_PARAMETERS {
                    Windowed: true.into(),
                    SwapEffect: D3DSWAPEFFECT_COPY,
                    hDeviceWindow: self.layer,
                    PresentationInterval: D3DPRESENT_INTERVAL_IMMEDIATE as u32,
                    ..Default::default()
                };
                if let Some(device) = &self.device {
                    device.Reset(&mut params)?;
                } else {
                    let api = Direct3DCreate9(D3D_SDK_VERSION)
                        .ok_or_else(windows::core::Error::from_thread)?;
                    api.CreateDevice(
                        0,
                        D3DDEVTYPE_HAL,
                        self.parent,
                        (D3DCREATE_HARDWARE_VERTEXPROCESSING
                            | D3DCREATE_FPU_PRESERVE
                            | D3DCREATE_NOWINDOWCHANGES) as u32,
                        &mut params,
                        &mut self.device,
                    )?;
                }
                self.size = size;
            }
            if let Some(device) = &self.device {
                device.Clear(0, null(), D3DCLEAR_TARGET as u32, KEY, 1.0, 0)?;
                // RTSS rozpoznaje scenę po narysowaniu przynajmniej jednego punktu.
                let point = [0, 0, 0, 1f32.to_bits(), KEY];
                device.SetFVF(D3DFVF_XYZRHW | D3DFVF_DIFFUSE)?;
                device.BeginScene()?;
                let drawn = device.DrawPrimitiveUP(
                    D3DPT_POINTLIST,
                    1,
                    point.as_ptr().cast(),
                    size_of_val(&point) as u32,
                );
                device.EndScene()?;
                drawn?;
                device.Present(null(), null(), HWND::default(), null())?;
                let _ = ShowWindow(self.layer, SW_SHOWNA);
            }
            Ok(())
        }
    }
}

unsafe extern "system" fn tick(layer: HWND, _: u32, _: usize, _: u32) {
    OVERLAY.with(|state| {
        if let Ok(mut current) = state.try_borrow_mut() {
            if let Some(overlay) = current.as_mut() {
                if overlay.layer == layer && overlay.render().is_err() {
                    *current = None;
                }
            }
        }
    });
}

impl Drop for Overlay {
    fn drop(&mut self) {
        unsafe {
            let _ = KillTimer(Some(self.layer), TIMER);
            self.device.take();
            let _ = DestroyWindow(self.layer);
        }
    }
}
