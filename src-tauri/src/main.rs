// Talks to the Rogue 65's settings channel (usage page 0xFF00, usage 2) for the page. Nothing else is opened.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use hidapi::HidApi;
use std::ffi::CString;
use std::sync::{mpsc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

const VENDOR: u16 = 0x35ae;
const PRODUCT: u16 = 0x02a4;
const USAGE_PAGE: u16 = 0xff00;
const USAGE: u16 = 2;
const REPORT: usize = 64;

enum Msg {
    Write(Vec<u8>),
    Stop,
}

#[derive(Default)]
struct Link(Mutex<Option<mpsc::Sender<Msg>>>);

fn find(api: &HidApi) -> Option<CString> {
    api.device_list()
        .find(|d| d.vendor_id() == VENDOR && d.product_id() == PRODUCT && d.usage_page() == USAGE_PAGE && d.usage() == USAGE)
        .map(|d| d.path().to_owned())
}

#[tauri::command]
fn hid_present() -> bool {
    HidApi::new().map(|api| find(&api).is_some()).unwrap_or(false)
}

#[tauri::command]
fn hid_open(app: AppHandle, link: State<Link>) -> Result<(), String> {
    let mut slot = link.0.lock().unwrap();
    if slot.is_some() {
        return Ok(());
    }
    let api = HidApi::new().map_err(|e| e.to_string())?;
    let path = find(&api).ok_or("The Rogue 65 was not found")?;
    let device = api.open_path(&path).map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<Msg>();
    *slot = Some(tx);
    std::thread::spawn(move || {
        let mut buf = [0u8; REPORT + 1];
        let mut lost = false;
        'run: loop {
            loop {
                match rx.try_recv() {
                    Ok(Msg::Write(data)) => {
                        // Report ID 0 goes in front of the 64 data bytes.
                        let mut out = vec![0u8];
                        out.extend_from_slice(&data);
                        if device.write(&out).is_err() {
                            lost = true;
                            break 'run;
                        }
                    }
                    Ok(Msg::Stop) | Err(mpsc::TryRecvError::Disconnected) => break 'run,
                    Err(mpsc::TryRecvError::Empty) => break,
                }
            }
            match device.read_timeout(&mut buf, 20) {
                Ok(0) => {}
                Ok(n) => {
                    app.emit("hid-input", buf[..n].to_vec()).ok();
                }
                Err(_) => {
                    lost = true;
                    break 'run;
                }
            }
        }
        *app.state::<Link>().0.lock().unwrap() = None;
        if lost {
            app.emit("hid-disconnect", ()).ok();
        }
    });
    Ok(())
}

#[tauri::command]
fn hid_write(data: Vec<u8>, link: State<Link>) -> Result<(), String> {
    if data.len() != REPORT {
        return Err(format!("A report is {REPORT} bytes"));
    }
    match link.0.lock().unwrap().as_ref() {
        Some(tx) => tx.send(Msg::Write(data)).map_err(|_| "The keyboard is not open".to_string()),
        None => Err("The keyboard is not open".to_string()),
    }
}

#[tauri::command]
fn hid_close(link: State<Link>) {
    if let Some(tx) = link.0.lock().unwrap().take() {
        tx.send(Msg::Stop).ok();
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Link::default())
        .invoke_handler(tauri::generate_handler![hid_present, hid_open, hid_write, hid_close])
        .run(tauri::generate_context!())
        .expect("the app failed to start");
}
