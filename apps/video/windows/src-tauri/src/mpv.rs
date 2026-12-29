// libmpv를 실행 중에 불러와 쓰는 얇은 연결. 화면을 막지 않도록 명령은 비동기 함수로 보낸다.
use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::path::Path;

use libloading::Library;

type Handle = *mut c_void;

const FORMAT_FLAG: c_int = 3;
const FORMAT_DOUBLE: c_int = 5;

#[repr(C)]
struct RawEvent {
    event_id: c_int,
    error: c_int,
    reply_userdata: u64,
    data: *mut c_void,
}

#[repr(C)]
struct RawProperty {
    name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

#[repr(C)]
struct RawEndFile {
    reason: c_int,
    error: c_int,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Value {
    // 지금은 값이 없다(예: 파일을 여는 중의 재생 시각).
    None,
    Flag(bool),
    Double(f64),
}

#[derive(Debug, PartialEq)]
pub enum Event {
    Shutdown,
    StartFile,
    FileLoaded,
    // 파일을 열거나 읽지 못해 끝났다.
    Failed,
    VideoReconfig,
    // 이동이나 시작 뒤 첫 장면이 나왔다.
    Restarted,
    Property(u64, Value),
    Other,
}

pub struct Mpv {
    handle: Handle,
    command: unsafe extern "C" fn(Handle, *const *const c_char) -> c_int,
    command_async: unsafe extern "C" fn(Handle, u64, *const *const c_char) -> c_int,
    get_string: unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char,
    free: unsafe extern "C" fn(*mut c_void),
    observe: unsafe extern "C" fn(Handle, u64, *const c_char, c_int) -> c_int,
    wait_event: unsafe extern "C" fn(Handle, f64) -> *mut RawEvent,
    terminate: unsafe extern "C" fn(Handle),
    // 위 함수들이 이 라이브러리 안을 가리키므로 함께 살아 있어야 한다.
    _library: Library,
}

// mpv의 클라이언트 함수는 여러 스레드에서 불러도 된다. wait_event만 한 스레드에서 부른다.
unsafe impl Send for Mpv {}
unsafe impl Sync for Mpv {}

fn text(value: &str) -> CString {
    // 경로와 옵션에는 NUL이 들어갈 수 없다. 섞였다면 그 앞까지만 쓴다.
    CString::new(value.split('\0').next().unwrap_or_default()).unwrap_or_default()
}

impl Mpv {
    pub fn new(dll: &Path, options: &[(&str, String)]) -> Result<Mpv, String> {
        unsafe {
            let library = Library::new(dll).map_err(|e| format!("재생 엔진을 불러오지 못했습니다: {e}"))?;
            macro_rules! function {
                ($name:literal) => {
                    *library.get(concat!($name, "\0").as_bytes()).map_err(|e| format!("재생 엔진의 함수를 찾지 못했습니다: {e}"))?
                };
            }
            let create: unsafe extern "C" fn() -> Handle = function!("mpv_create");
            let set_option: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int = function!("mpv_set_option_string");
            let initialize: unsafe extern "C" fn(Handle) -> c_int = function!("mpv_initialize");
            let handle = create();
            if handle.is_null() {
                return Err("재생 엔진을 만들지 못했습니다".into());
            }
            let mpv = Mpv {
                handle,
                command: function!("mpv_command"),
                command_async: function!("mpv_command_async"),
                get_string: function!("mpv_get_property_string"),
                free: function!("mpv_free"),
                observe: function!("mpv_observe_property"),
                wait_event: function!("mpv_wait_event"),
                terminate: function!("mpv_terminate_destroy"),
                _library: library,
            };
            for (name, value) in options {
                let code = set_option(handle, text(name).as_ptr(), text(value).as_ptr());
                if code < 0 {
                    return Err(format!("재생 엔진이 {name}={value} 설정을 받지 않았습니다({code})"));
                }
            }
            let code = initialize(handle);
            if code < 0 {
                return Err(format!("재생 엔진을 시작하지 못했습니다({code})"));
            }
            Ok(mpv)
        }
    }

    fn with_args<T>(args: &[&str], run: impl FnOnce(*const *const c_char) -> T) -> T {
        let owned: Vec<CString> = args.iter().map(|arg| text(arg)).collect();
        let mut pointers: Vec<*const c_char> = owned.iter().map(|arg| arg.as_ptr()).collect();
        pointers.push(std::ptr::null());
        run(pointers.as_ptr())
    }

    // 보낸 순서대로 실행되고 끝나기를 기다리지 않는다.
    pub fn send(&self, args: &[&str]) {
        Self::with_args(args, |raw| unsafe { (self.command_async)(self.handle, 0, raw) });
    }

    pub fn run(&self, args: &[&str]) -> bool {
        Self::with_args(args, |raw| unsafe { (self.command)(self.handle, raw) }) >= 0
    }

    pub fn set(&self, name: &str, value: &str) {
        self.send(&["set", name, value]);
    }

    pub fn get(&self, name: &str) -> Option<String> {
        unsafe {
            let raw = (self.get_string)(self.handle, text(name).as_ptr());
            if raw.is_null() {
                return None;
            }
            let value = CStr::from_ptr(raw).to_string_lossy().into_owned();
            (self.free)(raw as *mut c_void);
            Some(value)
        }
    }

    pub fn number(&self, name: &str) -> Option<f64> {
        self.get(name)?.parse().ok()
    }

    pub fn observe_flag(&self, id: u64, name: &str) {
        unsafe { (self.observe)(self.handle, id, text(name).as_ptr(), FORMAT_FLAG) };
    }

    pub fn observe_double(&self, id: u64, name: &str) {
        unsafe { (self.observe)(self.handle, id, text(name).as_ptr(), FORMAT_DOUBLE) };
    }

    // 한 스레드에서만 부른다. 시간 안에 일어난 일이 없으면 None이다.
    pub fn wait(&self, seconds: f64) -> Option<Event> {
        unsafe {
            let event = &*(self.wait_event)(self.handle, seconds);
            Some(match event.event_id {
                0 => return None,
                1 => Event::Shutdown,
                6 => Event::StartFile,
                7 => {
                    const REASON_ERROR: c_int = 4;
                    let end = &*(event.data as *const RawEndFile);
                    if end.reason == REASON_ERROR { Event::Failed } else { Event::Other }
                }
                8 => Event::FileLoaded,
                17 => Event::VideoReconfig,
                21 => Event::Restarted,
                22 => {
                    let property = &*(event.data as *const RawProperty);
                    let value = match property.format {
                        FORMAT_FLAG => Value::Flag(*(property.data as *const c_int) != 0),
                        FORMAT_DOUBLE => Value::Double(*(property.data as *const f64)),
                        _ => Value::None,
                    };
                    Event::Property(event.reply_userdata, value)
                }
                _ => Event::Other,
            })
        }
    }
}

impl Drop for Mpv {
    fn drop(&mut self) {
        unsafe { (self.terminate)(self.handle) };
    }
}
