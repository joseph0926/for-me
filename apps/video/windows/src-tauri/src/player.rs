// 재생 중인 영상 하나의 상태. mpv에 명령을 보내고, mpv가 알려 준 일을 화면과 이어보기 기록에 전한다.
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};

use crate::library::{self, path_key, title_of};
use crate::mpv::{Event, Mpv, Value};
use crate::progress::Progress;
use crate::store::{Record, Store, SubtitleChoice, SubtitleSettings, DEFAULT_SUBTITLE_SIZE};
use crate::subtitles::{language_name, Language, Subtitles, MAX_BYTES};
use crate::surface::{client_size, Surface};

const TIME: u64 = 1;
const DURATION: u64 = 2;
const EOF: u64 = 3;

const SAVE_EVERY: Duration = Duration::from_secs(2);
const TIME_EVENT_EVERY: Duration = Duration::from_millis(200);
const RATE_RANGE: std::ops::RangeInclusive<f64> = 0.25..=4.0;
const MAX_DELAY_MS: i64 = 60_000;
const SUBTITLE_SIZES: std::ops::RangeInclusive<u32> = 12..=40;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Failure {
    // 파일이 없거나 옮겨졌다.
    Missing,
    // 파일은 있는데 재생하지 못했다.
    Unplayable,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Fit {
    #[default]
    Contain,
    Cover,
    Stretch,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum SubtitleFailure {
    // 자막으로 읽을 수 없는 내용이다.
    Invalid,
    // 파일이 없거나 열 수 없다.
    Unreadable,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase", tag = "kind")]
enum ActiveSubtitle {
    Off,
    Embedded { id: i64 },
    External,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
struct EmbeddedTrack {
    id: i64,
    label: String,
    #[serde(skip)]
    preferred: u8,
}

struct ExternalSubtitle {
    path: PathBuf,
    subtitles: Subtitles,
    language: String,
}

struct SubtitleState {
    settings: SubtitleSettings,
    active: ActiveSubtitle,
    embedded: Vec<EmbeddedTrack>,
    external: Option<ExternalSubtitle>,
    failure: Option<SubtitleFailure>,
    // 옆 자막을 찾는 일과 mpv가 트랙을 읽는 일이 모두 끝나야 무엇을 보일지 정한다.
    searched: bool,
    settled: bool,
    shown: String,
}

struct Session {
    path: PathBuf,
    bytes: u64,
    progress: Progress,
    paused: bool,
    // 시간 막대를 끄는 동안 들어오는 시각은 이어보기 위치가 아니다.
    dragging: bool,
    started: bool,
    loaded: bool,
    visible: bool,
    ended: bool,
    failure: Option<Failure>,
    resumed_from_ms: i64,
    next: Option<PathBuf>,
    seek_at: Instant,
    saved_at: Instant,
    told_at: Instant,
    subtitle: SubtitleState,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalDto {
    name: String,
    languages: Vec<Language>,
    language: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SubtitleDto {
    active: ActiveSubtitle,
    embedded: Vec<EmbeddedTrack>,
    external: Option<ExternalDto>,
    failure: Option<SubtitleFailure>,
    delay_ms: i64,
    size: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionDto {
    path: String,
    title: String,
    position_ms: i64,
    duration_ms: i64,
    paused: bool,
    loading: bool,
    ended: bool,
    failure: Option<Failure>,
    resumed_from_ms: i64,
    next_title: Option<String>,
    subtitle: SubtitleDto,
}

#[derive(Clone, Copy)]
struct Controls {
    volume: u32,
    muted: bool,
    rate: f64,
    fit: Fit,
    // 음량은 끄는 동안 자주 바뀌므로 이벤트 스레드가 모아서 저장한다.
    unsaved: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StateDto {
    session: Option<SessionDto>,
    volume: u32,
    muted: bool,
    rate: f64,
    fit: Fit,
}

pub struct Player {
    app: AppHandle,
    mpv: Mpv,
    store: Arc<Mutex<Store>>,
    session: Mutex<Option<Session>>,
    controls: Mutex<Controls>,
    // 열기를 부를 때마다 하나씩 오른다. 늦게 끝난 앞 영상의 자막 찾기를 버리는 기준이다.
    opened: AtomicU64,
    surface: Mutex<Option<Surface>>,
    // HWND는 스레드 사이로 넘길 수 없어 숫자로 둔다.
    hwnd: isize,
}

fn now_ms() -> i64 {
    library::millis(Ok(SystemTime::now()))
}

fn seconds(ms: i64) -> String {
    format!("{:.3}", ms as f64 / 1000.0)
}

fn read_subtitles(path: &Path) -> Result<Subtitles, SubtitleFailure> {
    let size = fs::metadata(path).map_err(|_| SubtitleFailure::Unreadable)?.len();
    if size > MAX_BYTES as u64 {
        return Err(SubtitleFailure::Invalid);
    }
    let bytes = fs::read(path).map_err(|_| SubtitleFailure::Unreadable)?;
    Subtitles::parse(&bytes).ok_or(SubtitleFailure::Invalid)
}

// mpv의 track-list에서 자막만 뽑는다. preferred는 자동으로 고를 때의 순위다(작을수록 앞).
fn embedded_tracks(json: &str) -> Vec<EmbeddedTrack> {
    #[derive(Deserialize)]
    #[serde(rename_all = "kebab-case")]
    struct Raw {
        id: i64,
        #[serde(rename = "type")]
        kind: String,
        lang: Option<String>,
        title: Option<String>,
        #[serde(default)]
        default: bool,
    }
    let tracks: Vec<Raw> = serde_json::from_str(json).unwrap_or_default();
    tracks.into_iter().filter(|track| track.kind == "sub").map(|track| {
        let language = track.lang.as_deref().map(language_name);
        let label = match (language.clone(), track.title) {
            (Some(language), Some(title)) if title != language => format!("{language} ({title})"),
            (Some(language), _) => language,
            (None, Some(title)) => title,
            (None, None) => format!("자막 {}", track.id),
        };
        let preferred = if language.as_deref() == Some("한국어") { 0 } else if track.default { 1 } else { 2 };
        EmbeddedTrack { id: track.id, label, preferred }
    }).collect()
}

fn automatic_track(tracks: &[EmbeddedTrack]) -> ActiveSubtitle {
    tracks.iter().filter(|track| track.preferred < 2).min_by_key(|track| track.preferred)
        .map_or(ActiveSubtitle::Off, |track| ActiveSubtitle::Embedded { id: track.id })
}

impl Session {
    fn title(&self) -> String {
        title_of(&self.path)
    }

    fn playing(&self) -> bool {
        self.loaded && !self.paused && !self.ended && !self.dragging && self.failure.is_none()
    }

    // 이동을 부탁한 뒤 흐른 재생 시간. 늦게 온 시각이 맞는 자리인지 견줄 때 쓴다.
    fn elapsed_playing_ms(&self, rate: f64) -> i64 {
        if self.paused { 0 } else { (self.seek_at.elapsed().as_millis() as f64 * rate) as i64 }
    }

    fn dto(&self) -> SessionDto {
        let subtitle = &self.subtitle;
        SessionDto {
            path: self.path.to_string_lossy().into_owned(),
            title: self.title(),
            position_ms: self.progress.position_ms(),
            duration_ms: self.progress.duration_ms(),
            paused: self.paused,
            loading: !self.visible && self.failure.is_none(),
            ended: self.ended,
            failure: self.failure,
            resumed_from_ms: self.resumed_from_ms,
            next_title: self.next.as_deref().map(title_of),
            subtitle: SubtitleDto {
                active: subtitle.active,
                embedded: subtitle.embedded.clone(),
                external: subtitle.external.as_ref().map(|external| ExternalDto {
                    name: library::file_name(&external.path),
                    languages: external.subtitles.languages(),
                    language: external.language.clone(),
                }),
                failure: subtitle.failure,
                delay_ms: subtitle.settings.delay_ms,
                size: subtitle.settings.size,
            },
        }
    }
}

impl Player {
    pub fn start(app: AppHandle, dll: &Path, hwnd: isize, store: Arc<Mutex<Store>>) -> Result<Arc<Player>, String> {
        let (volume, muted) = {
            let store = store.lock().unwrap();
            (store.library().volume.min(100), store.library().muted)
        };
        let window = HWND(hwnd as _);
        let (width, height) = client_size(window).unwrap_or((1280, 800));
        let on = |value: bool| if value { "yes" } else { "no" }.to_string();
        let options: Vec<(&str, String)> = vec![
            // 사용자의 mpv 설정과 기본 단축키, 옆에 있는 파일이 끼어들지 않게 한다.
            ("config", on(false)),
            ("terminal", on(false)),
            ("input-default-bindings", on(false)),
            ("osd-level", "0".into()),
            ("autoload-files", on(false)),
            ("access-references", on(false)),
            ("vo", "gpu-next".into()),
            ("gpu-api", "d3d11".into()),
            ("gpu-context", "d3d11".into()),
            ("d3d11-output-mode", "composition".into()),
            ("d3d11-composition-size", format!("{width}x{height}")),
            ("hwdec", "auto-safe".into()),
            // 영상을 닫아도 그리는 곳을 남겨 다음 영상이 바로 뜬다.
            ("idle", on(true)),
            ("force-window", on(true)),
            ("keep-open", on(true)),
            ("keep-open-pause", on(false)),
            ("hr-seek", on(true)),
            ("audio-fallback-to-null", on(true)),
            ("volume-max", "100".into()),
            ("volume", volume.to_string()),
            ("mute", on(muted)),
            ("sid", "no".into()),
            ("sub-font", "Malgun Gothic".into()),
        ];
        let mpv = Mpv::new(dll, &options)?;
        mpv.observe_double(TIME, "time-pos");
        mpv.observe_double(DURATION, "duration");
        mpv.observe_flag(EOF, "eof-reached");
        let surface = Surface::new(window).map_err(|e| format!("영상을 그릴 자리를 만들지 못했습니다: {e}"))?;
        let player = Arc::new(Player {
            app,
            mpv,
            store,
            session: Mutex::new(None),
            controls: Mutex::new(Controls { volume, muted, rate: 1.0, fit: Fit::Contain, unsaved: false }),
            opened: AtomicU64::new(0),
            surface: Mutex::new(Some(surface)),
            hwnd,
        });
        let events = player.clone();
        std::thread::spawn(move || events.listen());
        Ok(player)
    }

    pub fn resized(&self) {
        if let Some((width, height)) = client_size(HWND(self.hwnd as _)) {
            self.mpv.set("d3d11-composition-size", &format!("{width}x{height}"));
        }
    }

    // ---- 열기와 닫기 ----

    pub fn open(&self, path: PathBuf, from_start: bool) {
        self.save();
        let shown = path.to_string_lossy().into_owned();
        let (record, settings) = {
            let store = self.store.lock().unwrap();
            (store.record(&shown).cloned(), store.subtitle(&shown))
        };
        let saved_ms = if from_start { 0 } else { record.map_or(0, |record| record.position_ms) };
        let bytes = fs::metadata(&path).ok().filter(|meta| meta.is_file()).map(|meta| meta.len());
        let ticket = {
            let mut current = self.session.lock().unwrap();
            let ticket = self.opened.fetch_add(1, Ordering::SeqCst) + 1;
            *current = Some(Session {
                path: path.clone(),
                bytes: bytes.unwrap_or(0),
                progress: Progress::new(saved_ms),
                paused: false,
                dragging: false,
                started: false,
                loaded: false,
                visible: false,
                ended: false,
                failure: bytes.is_none().then_some(Failure::Missing),
                resumed_from_ms: saved_ms,
                next: None,
                seek_at: Instant::now(),
                saved_at: Instant::now(),
                told_at: Instant::now(),
                subtitle: SubtitleState {
                    settings: settings.clone(),
                    active: ActiveSubtitle::Off,
                    embedded: Vec::new(),
                    external: None,
                    failure: None,
                    searched: false,
                    settled: false,
                    shown: String::new(),
                },
            });
            if bytes.is_some() {
                self.mpv.set("pause", "no");
                self.mpv.set("sub-delay", &seconds(settings.delay_ms));
                self.mpv.set("sub-scale", &format!("{:.3}", f64::from(settings.size) / f64::from(DEFAULT_SUBTITLE_SIZE)));
                self.mpv.send(&["loadfile", &shown, "replace", "-1", &format!("start={},sid=no", seconds(saved_ms))]);
            } else {
                self.mpv.send(&["stop"]);
            }
            ticket
        };
        self.tell();
        self.tell_subtitle("");
        if bytes.is_none() {
            return;
        }

        // 재생을 먼저 시작하고 다음 영상과 자막을 찾는다. 느린 드라이브에서도 첫 장면이 늦어지지 않는다.
        let next = library::next_video(&path);
        let chosen = match &settings.choice {
            Some(SubtitleChoice::External { path }) => Some(PathBuf::from(path)),
            _ => library::subtitle_for(&path),
        };
        let subtitles = chosen.map(|path| (read_subtitles(&path), path));
        let mut current = self.session.lock().unwrap();
        if self.opened.load(Ordering::SeqCst) != ticket {
            return;
        }
        let Some(session) = current.as_mut() else { return };
        session.next = next;
        match subtitles {
            Some((Ok(subtitles), path)) => session.subtitle.external = Some(external(&session.subtitle.settings, path, subtitles)),
            // 스스로 찾은 자막이 깨졌으면 조용히 넘어가고, 사용자가 고른 자막이면 알린다.
            Some((Err(failure), _)) if matches!(settings.choice, Some(SubtitleChoice::External { .. })) => {
                session.subtitle.failure = Some(failure);
            }
            _ => {}
        }
        session.subtitle.searched = true;
        self.settle_subtitle(session);
        drop(current);
        self.tell();
    }

    pub fn close(&self) {
        self.save();
        {
            let mut current = self.session.lock().unwrap();
            self.opened.fetch_add(1, Ordering::SeqCst);
            *current = None;
            self.mpv.send(&["stop"]);
        }
        self.tell();
        self.tell_subtitle("");
    }

    pub fn is_open(&self, path: &str) -> bool {
        let key = path_key(path);
        self.session.lock().unwrap().as_ref().is_some_and(|session| path_key(&session.path.to_string_lossy()) == key)
    }

    pub fn next_path(&self) -> Option<PathBuf> {
        self.session.lock().unwrap().as_ref()?.next.clone()
    }

    // ---- 조작 ----

    fn change(&self, edit: impl FnOnce(&Mpv, &mut Session)) {
        if let Some(session) = self.session.lock().unwrap().as_mut().filter(|session| session.failure.is_none()) {
            edit(&self.mpv, session);
        }
        self.tell();
    }

    pub fn set_paused(&self, paused: bool) {
        self.change(|mpv, session| {
            if session.ended && !paused {
                Self::jump(mpv, session, 0);
            }
            session.paused = paused;
            mpv.set("pause", if paused { "yes" } else { "no" });
        });
        if paused {
            self.save();
        } else {
            self.finish_if_ended();
        }
    }

    fn jump(mpv: &Mpv, session: &mut Session, position_ms: i64) {
        session.progress.seek(position_ms);
        session.ended = false;
        session.seek_at = Instant::now();
        mpv.send(&["seek", &seconds(session.progress.position_ms()), "absolute+exact"]);
    }

    // 끄는 동안: 가까운 기준 장면(혼자 풀 수 있는 장면)만 보여 손을 따라간다.
    pub fn drag(&self, position_ms: i64) {
        let mut current = self.session.lock().unwrap();
        let Some(session) = current.as_mut().filter(|session| session.failure.is_none()) else { return };
        if !session.dragging {
            session.dragging = true;
            self.mpv.set("pause", "yes");
        }
        self.mpv.send(&["seek", &seconds(position_ms.max(0)), "absolute+keyframes"]);
    }

    // 놓으면: 고른 시각의 장면으로 정확히 간다.
    pub fn seek(&self, position_ms: i64) {
        self.change(|mpv, session| {
            session.dragging = false;
            Self::jump(mpv, session, position_ms);
            mpv.set("pause", if session.paused { "yes" } else { "no" });
        });
        self.save();
    }

    // 끌다가 취소하면 끌기 전 자리로 돌아간다.
    pub fn cancel_drag(&self) {
        let position = self.session.lock().unwrap().as_ref().filter(|session| session.dragging).map(|session| session.progress.position_ms());
        if let Some(position) = position {
            self.seek(position);
        }
    }

    pub fn skip(&self, delta_ms: i64) {
        self.change(|mpv, session| {
            let target = session.progress.position_ms().saturating_add(delta_ms);
            Self::jump(mpv, session, target);
        });
        self.save();
    }

    pub fn set_volume(&self, volume: u32, muted: bool) {
        let volume = volume.min(100);
        {
            let mut controls = self.controls.lock().unwrap();
            (controls.volume, controls.muted, controls.unsaved) = (volume, muted, true);
        }
        self.mpv.set("volume", &volume.to_string());
        self.mpv.set("mute", if muted { "yes" } else { "no" });
        self.tell();
    }

    // 연달아 누르면 화면이 새 음량을 받기 전에 다음 입력이 오므로, 화면이 아는 값이 아니라 여기의 값에 더한다.
    pub fn change_volume(&self, step: i32) -> u32 {
        let volume = {
            let mut controls = self.controls.lock().unwrap();
            controls.volume = controls.volume.saturating_add_signed(step).min(100);
            controls.volume
        };
        self.set_volume(volume, false);
        volume
    }

    pub fn set_rate(&self, rate: f64) {
        if !RATE_RANGE.contains(&rate) {
            return;
        }
        self.controls.lock().unwrap().rate = rate;
        self.mpv.set("speed", &rate.to_string());
        self.tell();
    }

    pub fn set_fit(&self, fit: Fit) {
        self.controls.lock().unwrap().fit = fit;
        self.mpv.set("keepaspect", if fit == Fit::Stretch { "no" } else { "yes" });
        self.mpv.set("panscan", if fit == Fit::Cover { "1" } else { "0" });
        self.tell();
    }

    // ---- 자막 ----

    // 무엇을 보일지 한 번만 정한다. 고른 적이 있으면 그것을, 없으면 옆 자막, 영상 속 한국어나 기본 자막 순이다.
    fn settle_subtitle(&self, session: &mut Session) {
        let subtitle = &mut session.subtitle;
        if subtitle.settled || !subtitle.searched || !session.loaded {
            return;
        }
        subtitle.settled = true;
        subtitle.active = match &subtitle.settings.choice {
            Some(SubtitleChoice::Off) => ActiveSubtitle::Off,
            Some(SubtitleChoice::Embedded { id }) if subtitle.embedded.iter().any(|track| track.id == *id) => ActiveSubtitle::Embedded { id: *id },
            Some(SubtitleChoice::External { .. }) if subtitle.external.is_none() => ActiveSubtitle::Off,
            _ if subtitle.external.is_some() => ActiveSubtitle::External,
            _ => automatic_track(&subtitle.embedded),
        };
        self.apply_subtitle(session);
    }

    fn apply_subtitle(&self, session: &mut Session) {
        let sid = match session.subtitle.active {
            ActiveSubtitle::Embedded { id } => id.to_string(),
            _ => "no".into(),
        };
        self.mpv.set("sid", &sid);
        self.update_subtitle_text(session, session.progress.position_ms());
    }

    fn update_subtitle_text(&self, session: &mut Session, time_ms: i64) {
        let subtitle = &mut session.subtitle;
        let text = match (&subtitle.active, &subtitle.external) {
            // 시각 조절이 양수면 자막이 그만큼 늦게 나온다.
            (ActiveSubtitle::External, Some(external)) => {
                external.subtitles.text_at(time_ms - subtitle.settings.delay_ms, &external.language)
            }
            _ => String::new(),
        };
        if text != subtitle.shown {
            subtitle.shown = text;
            self.tell_subtitle(&subtitle.shown);
        }
    }

    fn change_subtitle(&self, edit: impl FnOnce(&Mpv, &mut SubtitleState)) {
        let edited = {
            let mut current = self.session.lock().unwrap();
            let Some(session) = current.as_mut().filter(|session| session.failure.is_none()) else { return };
            edit(&self.mpv, &mut session.subtitle);
            self.apply_subtitle(session);
            (session.path.to_string_lossy().into_owned(), session.subtitle.settings.clone())
        };
        let saved = self.store.lock().unwrap().put_subtitle(&edited.0, edited.1);
        self.report(saved);
        self.tell();
    }

    pub fn choose_subtitle_off(&self) {
        self.change_subtitle(|_, subtitle| {
            subtitle.active = ActiveSubtitle::Off;
            subtitle.settings.choice = Some(SubtitleChoice::Off);
        });
    }

    pub fn choose_embedded(&self, id: i64) {
        self.change_subtitle(|_, subtitle| {
            if subtitle.embedded.iter().any(|track| track.id == id) {
                subtitle.active = ActiveSubtitle::Embedded { id };
                subtitle.settings.choice = Some(SubtitleChoice::Embedded { id });
            }
        });
    }

    pub fn choose_external(&self, language: Option<String>) {
        self.change_subtitle(|_, subtitle| {
            let Some(external) = &mut subtitle.external else { return };
            if let Some(language) = language.filter(|id| external.subtitles.languages().iter().any(|known| known.id == *id)) {
                subtitle.settings.languages.insert(path_key(&external.path.to_string_lossy()), language.clone());
                external.language = language;
            }
            subtitle.active = ActiveSubtitle::External;
            subtitle.settings.choice = Some(SubtitleChoice::External { path: external.path.to_string_lossy().into_owned() });
        });
    }

    // 파일을 읽는 동안 다른 영상을 열었으면 결과를 버린다. 읽지 못하면 보던 자막을 그대로 둔다.
    pub fn load_subtitle(&self, path: PathBuf) {
        let ticket = self.opened.load(Ordering::SeqCst);
        let read = read_subtitles(&path);
        match read {
            Ok(subtitles) => {
                {
                    let mut current = self.session.lock().unwrap();
                    if self.opened.load(Ordering::SeqCst) != ticket {
                        return;
                    }
                    let Some(session) = current.as_mut() else { return };
                    session.subtitle.external = Some(external(&session.subtitle.settings, path, subtitles));
                    session.subtitle.failure = None;
                    session.subtitle.settled = true;
                }
                self.choose_external(None);
            }
            Err(failure) => {
                if let Some(session) = self.session.lock().unwrap().as_mut().filter(|_| self.opened.load(Ordering::SeqCst) == ticket) {
                    session.subtitle.failure = Some(failure);
                }
                self.tell();
            }
        }
    }

    pub fn set_subtitle_delay(&self, delay_ms: i64) {
        self.change_subtitle(|mpv, subtitle| {
            subtitle.settings.delay_ms = delay_ms.clamp(-MAX_DELAY_MS, MAX_DELAY_MS);
            mpv.set("sub-delay", &seconds(subtitle.settings.delay_ms));
        });
    }

    pub fn set_subtitle_size(&self, size: u32) {
        self.change_subtitle(|mpv, subtitle| {
            subtitle.settings.size = size.clamp(*SUBTITLE_SIZES.start(), *SUBTITLE_SIZES.end());
            mpv.set("sub-scale", &format!("{:.3}", f64::from(subtitle.settings.size) / f64::from(DEFAULT_SUBTITLE_SIZE)));
        });
    }

    // ---- 알림과 저장 ----

    pub fn state(&self) -> StateDto {
        let session = self.session.lock().unwrap().as_ref().map(Session::dto);
        let controls = *self.controls.lock().unwrap();
        StateDto { session, volume: controls.volume, muted: controls.muted, rate: controls.rate, fit: controls.fit }
    }

    fn tell(&self) {
        let _ = self.app.emit("player:state", self.state());
    }

    fn tell_subtitle(&self, text: &str) {
        let _ = self.app.emit("player:subtitle", text);
    }

    fn report(&self, saved: Result<(), String>) {
        if let Err(error) = saved {
            let _ = self.app.emit("app:warning", error);
        }
    }

    pub fn save(&self) {
        let record = {
            let mut current = self.session.lock().unwrap();
            let Some(session) = current.as_mut() else { return };
            session.saved_at = Instant::now();
            let Some(snapshot) = session.progress.snapshot() else { return };
            Record {
                path: session.path.to_string_lossy().into_owned(),
                position_ms: snapshot.position_ms,
                duration_ms: snapshot.duration_ms,
                played_at_ms: now_ms(),
                bytes: session.bytes,
            }
        };
        let saved = self.store.lock().unwrap().put_record(record);
        self.report(saved);
    }

    // 조작 막대가 보이는 동안 영상 속 자막이 가리지 않게 올린다. 파일에서 읽은 자막은 웹 화면이 옮긴다.
    pub fn lift_subtitle(&self, lifted: bool) {
        self.mpv.set("sub-pos", if lifted { "86" } else { "100" });
    }

    pub fn save_controls(&self) {
        let controls = {
            let mut controls = self.controls.lock().unwrap();
            if !controls.unsaved {
                return;
            }
            controls.unsaved = false;
            *controls
        };
        let saved = self.store.lock().unwrap().edit_library(|library| {
            library.volume = controls.volume;
            library.muted = controls.muted;
        });
        self.report(saved);
    }

    // ---- mpv가 알려 준 일 ----

    fn listen(&self) {
        let mut awake = false;
        let mut controls_saved = Instant::now();
        loop {
            // 재생 중에는 알림이 끊이지 않으므로 음량은 기다림이 끝났을 때가 아니라 지난 시간으로 저장한다.
            if controls_saved.elapsed() >= Duration::from_secs(1) {
                self.save_controls();
                controls_saved = Instant::now();
            }
            // 화면 꺼짐 상태는 이 스레드에 붙어 있어 여기서 바꾼다.
            match self.mpv.wait(1.0) {
                Some(Event::Shutdown) => return,
                Some(event) => self.handle(event),
                None => {}
            }
            let playing = self.session.lock().unwrap().as_ref().is_some_and(Session::playing);
            if playing != awake {
                awake = playing;
                let keep = if playing { ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS };
                unsafe { SetThreadExecutionState(keep) };
            }
        }
    }

    fn handle(&self, event: Event) {
        match event {
            Event::StartFile => {
                if let Some(session) = self.session.lock().unwrap().as_mut() {
                    session.started = true;
                }
            }
            Event::FileLoaded => self.on_loaded(),
            Event::VideoReconfig => self.attach(),
            Event::Restarted => {
                self.attach();
                let first = self.session.lock().unwrap().as_mut().filter(|session| session.loaded)
                    .is_some_and(|session| !std::mem::replace(&mut session.visible, true));
                if first {
                    self.tell();
                }
                self.finish_if_ended();
            }
            Event::Failed => self.on_failed(),
            Event::Property(TIME, Value::Double(time)) => self.on_time((time * 1000.0).round() as i64),
            Event::Property(DURATION, Value::Double(duration)) => {
                if let Some(session) = self.session.lock().unwrap().as_mut().filter(|session| session.loaded) {
                    session.progress.update_duration((duration * 1000.0).round() as i64);
                }
                self.tell();
            }
            Event::Property(EOF, Value::Flag(true)) => self.finish_if_ended(),
            _ => {}
        }
    }

    // mpv가 그림을 그릴 곳을 새로 만들면 창에 다시 붙인다.
    fn attach(&self) {
        let swapchain = self.mpv.get("display-swapchain").and_then(|value| value.parse::<isize>().ok()).unwrap_or(0);
        if let Some(surface) = self.surface.lock().unwrap().as_mut() {
            if let Err(error) = surface.show(swapchain) {
                let _ = self.app.emit("app:warning", format!("영상을 화면에 붙이지 못했습니다: {error}"));
            }
        }
    }

    fn on_loaded(&self) {
        self.attach();
        let duration = self.mpv.number("duration").map_or(0, |value| (value * 1000.0).round() as i64);
        let tracks = embedded_tracks(&self.mpv.get("track-list").unwrap_or_default());
        {
            let mut current = self.session.lock().unwrap();
            let Some(session) = current.as_mut().filter(|session| session.started) else { return };
            session.loaded = true;
            session.seek_at = Instant::now();
            let saved_ms = session.progress.position_ms();
            session.progress.update_duration(duration);
            // 저장한 위치가 영상 길이를 넘으면 처음부터 본다.
            if saved_ms > 0 && session.progress.position_ms() == 0 {
                session.resumed_from_ms = 0;
                self.mpv.send(&["seek", "0", "absolute+exact"]);
            }
            session.subtitle.embedded = tracks;
            self.settle_subtitle(session);
        }
        self.tell();
    }

    fn on_time(&self, time_ms: i64) {
        let rate = self.controls.lock().unwrap().rate;
        let mut save = false;
        let mut told = None;
        if let Some(session) = self.session.lock().unwrap().as_mut().filter(|session| session.loaded) {
            self.update_subtitle_text(session, time_ms);
            if session.dragging || session.ended {
                return;
            }
            let elapsed = session.elapsed_playing_ms(rate);
            if !session.progress.accept_time(time_ms, elapsed) {
                return;
            }
            save = session.playing() && session.saved_at.elapsed() >= SAVE_EVERY;
            if session.paused || session.told_at.elapsed() >= TIME_EVENT_EVERY {
                session.told_at = Instant::now();
                told = Some(session.progress.position_ms());
            }
        }
        if let Some(position) = told {
            let _ = self.app.emit("player:time", position);
        }
        if save {
            self.save();
        }
    }

    // 멈춘 채 끝을 고른 것은 끝까지 본 것이 아니므로 기록을 처음으로 돌리지 않는다.
    fn finish_if_ended(&self) {
        if self.mpv.get("eof-reached").as_deref() != Some("yes") {
            return;
        }
        {
            let mut current = self.session.lock().unwrap();
            let Some(session) = current.as_mut().filter(|session| session.playing()) else { return };
            // 보던 중에 드라이브가 빠져도 mpv는 끝으로 알린다. 그때는 보던 위치를 지킨다.
            if !session.path.is_file() {
                session.failure = Some(Failure::Missing);
            } else {
                session.progress.finish();
                session.ended = true;
            }
        }
        self.save();
        self.tell();
    }

    fn on_failed(&self) {
        {
            let mut current = self.session.lock().unwrap();
            let Some(session) = current.as_mut().filter(|session| session.started) else { return };
            session.failure = Some(if session.path.is_file() { Failure::Unplayable } else { Failure::Missing });
        }
        self.tell();
        self.tell_subtitle("");
    }
}

fn external(settings: &SubtitleSettings, path: PathBuf, subtitles: Subtitles) -> ExternalSubtitle {
    let language = settings.languages.get(&path_key(&path.to_string_lossy()))
        .filter(|id| subtitles.languages().iter().any(|language| language.id == **id))
        .cloned()
        .unwrap_or_else(|| subtitles.default_language().to_string());
    ExternalSubtitle { path, subtitles, language }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_tracks_prefer_korean_then_default() {
        let json = r#"[{"id":1,"type":"video"},{"id":1,"type":"sub","lang":"eng","default":true},
            {"id":2,"type":"sub","lang":"kor","title":"전체"},{"id":3,"type":"sub"}]"#;
        let tracks = embedded_tracks(json);
        assert_eq!(tracks.iter().map(|track| track.label.as_str()).collect::<Vec<_>>(), ["영어", "한국어 (전체)", "자막 3"]);
        assert_eq!(automatic_track(&tracks), ActiveSubtitle::Embedded { id: 2 });
        assert_eq!(automatic_track(&tracks[..1]), ActiveSubtitle::Embedded { id: 1 });
        assert_eq!(automatic_track(&tracks[2..]), ActiveSubtitle::Off);
        assert!(embedded_tracks("").is_empty());
    }
}
