// 영상 옆에 따로 있는 자막 파일(SRT, SMI, VTT, ASS)을 읽는다. Android 장면의 TextSubtitles와 같은 입력에 같은 결과를 낸다.
use std::collections::HashMap;
use std::sync::LazyLock;

use encoding_rs::{Encoding, EUC_KR, UTF_16BE, UTF_16LE, UTF_8};
use regex::Regex;
use serde::Serialize;

pub const MAX_BYTES: usize = 2 * 1024 * 1024;
const LAST_SAMI_LINE_MS: i64 = 5_000;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Language {
    pub id: String,
    pub label: String,
    #[serde(skip)]
    tag: Option<String>,
}

impl Language {
    fn korean(&self) -> bool {
        match &self.tag {
            Some(tag) => tag.split('-').next().is_some_and(|main| main.eq_ignore_ascii_case("ko")),
            None => {
                let id = self.id.to_lowercase();
                id.starts_with("kr") || id.starts_with("ko")
            }
        }
    }
}

struct Cue {
    start: i64,
    end: i64,
    text: String,
}

struct Track {
    language: Language,
    cues: Vec<Cue>,
}

pub struct Subtitles {
    tracks: Vec<Track>,
}

macro_rules! pattern {
    ($name:ident, $source:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($source).unwrap());
    };
}

pattern!(BLOCKS, r"\n(?:[ \t]*\n)+");
pattern!(HTML_TAG, r"<[^>]*>");
pattern!(OVERRIDE_BLOCK, r"\{[^}]*\}");
pattern!(VTT_HEADER, r"^WEBVTT(?:[ \t].*)?$");
pattern!(SAMI_ROOT, r"(?is)^\s*(?:(?:<\?xml[^>]*\?>|<!--.*?-->|<!DOCTYPE\s+[^>]*>)\s*)*<SAMI(?:\s[^>]*)?>");
pattern!(SRT_STYLE_TAG, r"(?i)</?(?:i|b|u|font)\b[^>]*>");
pattern!(SRT_POSITION_TAG, r"\{\\[^}]*\}");
pattern!(SRT_TIMING, r"^([0-9]{1,4}):([0-5][0-9]):([0-5][0-9])[,.]([0-9]{3})\s*-->\s*([0-9]{1,4}):([0-5][0-9]):([0-5][0-9])[,.]([0-9]{3})(?:\s+.*)?$");
pattern!(VTT_TIMING, r"^(?:([0-9]+):)?([0-5][0-9]):([0-5][0-9])\.([0-9]{3})\s+-->\s+(?:([0-9]+):)?([0-5][0-9]):([0-5][0-9])\.([0-9]{3})(?:\s+.*)?$");
pattern!(SAMI_SYNC, r#"(?i)<SYNC\b[^>]*?\bStart\s*=\s*["']?([0-9]+)[^>]*>"#);
pattern!(SAMI_PARAGRAPH, r"(?i)<P\b([^>]*)>");
pattern!(SAMI_CLASS, r#"(?i)\bClass\s*=\s*["']?([\w-]+)"#);
pattern!(SAMI_LINE_BREAK, r"(?i)<br\s*/?>");
pattern!(SAMI_BODY_END, r"(?is)</BODY>.*");
pattern!(STYLE_ELEMENT, r"(?is)<style\b[^>]*>(.*?)</style\s*>");
pattern!(CLASS_RULE, r"\.([\w-]+)\s*\{([^}]*)\}");
pattern!(ENTITY, r"(?i)&(nbsp|lt|gt|quot|#39|lrm|rlm|amp);");
pattern!(ASS_TIME, r"^([0-9]+):([0-5][0-9]):([0-5][0-9])[.:]([0-9]{1,3})$");
pattern!(ASS_DRAWING, r"\\p[1-9]");

impl Subtitles {
    // 읽을 수 있는 대사가 하나도 없으면 자막이 아닌 것으로 본다.
    pub fn parse(bytes: &[u8]) -> Option<Subtitles> {
        if bytes.len() > MAX_BYTES {
            return None;
        }
        let decoded = decode(bytes)?;
        let content = decoded.trim_start_matches('\u{FEFF}').replace("\r\n", "\n").replace('\r', "\n");
        let content = content.trim();
        let mut tracks = if SAMI_ROOT.is_match(content) {
            read_sami(content)
        } else {
            let first_line = content.lines().next().unwrap_or_default();
            let cues = if VTT_HEADER.is_match(first_line) {
                read_vtt(content)
            } else {
                let srt = read_srt(content);
                if srt.is_empty() { read_ass(content) } else { srt }
            };
            vec![Track { language: Language { id: String::new(), label: String::new(), tag: None }, cues }]
        };
        for track in &mut tracks {
            track.cues.retain(|cue| cue.end > cue.start && !cue.text.is_empty());
            track.cues.sort_by_key(|cue| cue.start);
        }
        tracks.retain(|track| !track.cues.is_empty());
        (!tracks.is_empty()).then_some(Subtitles { tracks })
    }

    pub fn languages(&self) -> Vec<Language> {
        self.tracks.iter().map(|track| track.language.clone()).collect()
    }

    pub fn default_language(&self) -> &str {
        let declared = self.tracks.iter().find(|track| track.language.tag.is_some() && track.language.korean());
        let guessed = || self.tracks.iter().find(|track| track.language.korean());
        &declared.or_else(guessed).unwrap_or(&self.tracks[0]).language.id
    }

    // 그 시각에 보여 줄 글. 겹친 대사는 시작한 순서로 잇는다.
    pub fn text_at(&self, time_ms: i64, language: &str) -> String {
        let track = self.tracks.iter().find(|track| track.language.id == language).unwrap_or(&self.tracks[0]);
        let started = track.cues.partition_point(|cue| cue.start <= time_ms);
        track.cues[..started].iter().filter(|cue| cue.end > time_ms).map(|cue| cue.text.as_str()).collect::<Vec<_>>().join("\n")
    }
}

// BOM이 있으면 그 인코딩을, 없으면 UTF-8을 먼저 시도하고 한국어 Windows의 CP949로 다시 읽는다.
// encoding_rs의 EUC_KR은 확장 한글까지 든 CP949다.
fn decode(bytes: &[u8]) -> Option<String> {
    let strict = |encoding: &'static Encoding, body: &[u8]| {
        encoding.decode_without_bom_handling_and_without_replacement(body).map(|text| text.into_owned())
    };
    match bytes {
        [0xEF, 0xBB, 0xBF, body @ ..] => strict(UTF_8, body),
        [0xFF, 0xFE, body @ ..] => strict(UTF_16LE, body),
        [0xFE, 0xFF, body @ ..] => strict(UTF_16BE, body),
        _ => strict(UTF_8, bytes).or_else(|| strict(EUC_KR, bytes)),
    }
}

fn decode_entities(text: &str) -> String {
    ENTITY.replace_all(text, |found: &regex::Captures| match found[1].to_ascii_lowercase().as_str() {
        "nbsp" => " ",
        "lt" => "<",
        "gt" => ">",
        "quot" => "\"",
        "#39" => "'",
        "amp" => "&",
        // 글 방향 표시는 보이지 않는 글자라 지운다.
        _ => "",
    }).into_owned()
}

fn join_lines<S: AsRef<str>>(lines: impl IntoIterator<Item = S>) -> String {
    let kept: Vec<String> = lines.into_iter().map(|line| line.as_ref().trim().to_string()).filter(|line| !line.is_empty()).collect();
    kept.join("\n")
}

fn milliseconds(hours: &str, minutes: &str, seconds: &str, fraction: &str) -> Option<i64> {
    let hours: i64 = if hours.is_empty() { 0 } else { hours.parse().ok()? };
    let fraction: i64 = format!("{fraction:0<3}")[..3].parse().ok()?;
    hours.checked_mul(3_600_000)?.checked_add(minutes.parse::<i64>().ok()? * 60_000 + seconds.parse::<i64>().ok()? * 1_000 + fraction)
}

fn cue_times(pattern: &Regex, line: &str) -> Option<(i64, i64)> {
    let found = pattern.captures(line.trim())?;
    let part = |index: usize| found.get(index).map_or("", |value| value.as_str());
    Some((milliseconds(part(1), part(2), part(3), part(4))?, milliseconds(part(5), part(6), part(7), part(8))?))
}

fn read_srt(content: &str) -> Vec<Cue> {
    BLOCKS.split(content).filter_map(|block| {
        let lines: Vec<&str> = block.lines().collect();
        let time_line = usize::from(lines.first()?.trim().parse::<i32>().is_ok());
        let (start, end) = cue_times(&SRT_TIMING, lines.get(time_line)?)?;
        let text = join_lines(lines[time_line + 1..].iter().map(|line| {
            SRT_POSITION_TAG.replace_all(&SRT_STYLE_TAG.replace_all(line, ""), "").into_owned()
        }));
        Some(Cue { start, end, text })
    }).collect()
}

fn read_vtt(content: &str) -> Vec<Cue> {
    BLOCKS.split(content).skip(1).filter_map(|block| {
        let lines: Vec<&str> = block.lines().collect();
        // 시각 줄 앞에는 대사 이름이 올 수 있고, NOTE와 STYLE 묶음에는 시각 줄이 없다.
        let time_line = lines.iter().position(|line| line.contains("-->")).filter(|index| *index <= 1)?;
        let (start, end) = cue_times(&VTT_TIMING, lines[time_line])?;
        let text = join_lines(lines[time_line + 1..].iter().map(|line| decode_entities(&HTML_TAG.replace_all(line, ""))));
        Some(Cue { start, end, text })
    }).collect()
}

// SYNC마다 언어(P의 Class)별 문장을 모으고, 같은 언어의 다음 SYNC에서 그 문장을 끝낸다.
fn read_sami(content: &str) -> Vec<Track> {
    let syncs: Vec<(usize, usize, i64)> = SAMI_SYNC.captures_iter(content).filter_map(|found| {
        let whole = found.get(0)?;
        Some((whole.start(), whole.end(), found[1].parse().ok()?))
    }).collect();
    let mut spoken: Vec<(String, i64, String)> = Vec::new();
    for (index, (_, body_start, start)) in syncs.iter().enumerate() {
        let body_end = syncs.get(index + 1).map_or(content.len(), |next| next.0);
        let body = SAMI_BODY_END.replace(&content[*body_start..body_end], "").into_owned();
        let paragraphs: Vec<_> = SAMI_PARAGRAPH.captures_iter(&body).collect();
        if paragraphs.is_empty() {
            spoken.push((String::new(), *start, sami_text(&body)));
        }
        for (at, paragraph) in paragraphs.iter().enumerate() {
            let class = SAMI_CLASS.captures(&paragraph[1]).map_or(String::new(), |found| found[1].to_string());
            let text_start = paragraph.get(0).map_or(0, |whole| whole.end());
            let text_end = paragraphs.get(at + 1).and_then(|next| next.get(0)).map_or(body.len(), |next| next.start());
            spoken.push((class, *start, sami_text(&body[text_start..text_end])));
        }
    }

    let declared = sami_languages(&content[..syncs.first().map_or(content.len(), |sync| sync.0)]);
    // 처음 나온 순서를 지킨다. 한국어가 없으면 첫 언어를 보여 준다.
    let mut order: Vec<String> = Vec::new();
    let mut lines: HashMap<String, Vec<(String, i64, String)>> = HashMap::new();
    for line in spoken {
        let id = line.0.to_lowercase();
        if !lines.contains_key(&id) {
            order.push(id.clone());
        }
        lines.entry(id).or_default().push(line);
    }
    order.into_iter().filter_map(|id| {
        let timeline = lines.remove(&id)?;
        let language = declared.get(&id).cloned().unwrap_or_else(|| Language { id, label: timeline[0].0.clone(), tag: None });
        let cues = timeline.iter().enumerate().map(|(index, (_, start, text))| Cue {
            start: *start,
            end: timeline.get(index + 1).map_or(start + LAST_SAMI_LINE_MS, |next| next.1),
            text: text.clone(),
        }).collect();
        Some(Track { language, cues })
    }).collect()
}

fn sami_languages(header: &str) -> HashMap<String, Language> {
    let mut languages = HashMap::new();
    for style in STYLE_ELEMENT.captures_iter(header) {
        for rule in CLASS_RULE.captures_iter(&style[1]) {
            let fields: HashMap<String, String> = rule[2].split(';').filter_map(|field| {
                let (name, value) = field.split_once(':')?;
                let value = value.trim().trim_matches('\'').trim_matches('"').to_string();
                (!value.trim().is_empty()).then(|| (name.trim().to_lowercase(), value))
            }).collect();
            let id = rule[1].to_lowercase();
            let tag = fields.get("lang").cloned();
            let label = fields.get("name").cloned().or_else(|| tag.as_deref().map(language_name)).unwrap_or_else(|| rule[1].to_string());
            languages.insert(id.clone(), Language { id, label, tag });
        }
    }
    languages
}

fn sami_text(html: &str) -> String {
    let broken = SAMI_LINE_BREAK.replace_all(html, "\n");
    join_lines(decode_entities(&HTML_TAG.replace_all(&broken, "")).lines())
}

// 자막과 영상 속 언어 표시(ko, kor, ko-KR)를 우리말 이름으로 바꾼다. 모르는 표시는 그대로 둔다.
pub fn language_name(tag: &str) -> String {
    let main = tag.split(['-', '_']).next().unwrap_or(tag).to_lowercase();
    let name = match main.as_str() {
        "ko" | "kor" => "한국어",
        "en" | "eng" => "영어",
        "ja" | "jpn" => "일본어",
        "zh" | "chi" | "zho" => "중국어",
        "es" | "spa" => "스페인어",
        "fr" | "fre" | "fra" => "프랑스어",
        "de" | "ger" | "deu" => "독일어",
        "it" | "ita" => "이탈리아어",
        "pt" | "por" => "포르투갈어",
        "ru" | "rus" => "러시아어",
        "vi" | "vie" => "베트남어",
        "th" | "tha" => "태국어",
        "id" | "ind" => "인도네시아어",
        "ar" | "ara" => "아랍어",
        "hi" | "hin" => "힌디어",
        "tr" | "tur" => "튀르키예어",
        "pl" | "pol" => "폴란드어",
        "nl" | "dut" | "nld" => "네덜란드어",
        _ => return tag.to_string(),
    };
    name.to_string()
}

// [Events]의 Format 줄로 칸 순서를 정한다. 마지막 칸인 Text에는 쉼표가 들어갈 수 있다.
fn read_ass(content: &str) -> Vec<Cue> {
    let mut format: Vec<String> =
        ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"].map(String::from).to_vec();
    let mut in_events = false;
    let mut cues = Vec::new();
    for line in content.lines().map(str::trim) {
        if line.starts_with('[') {
            in_events = line.eq_ignore_ascii_case("[Events]");
            continue;
        }
        let Some((name, fields)) = line.split_once(':').filter(|_| in_events) else { continue };
        if name.eq_ignore_ascii_case("Format") {
            format = fields.split(',').map(|field| field.trim().to_lowercase()).collect();
        } else if name.eq_ignore_ascii_case("Dialogue") {
            cues.extend(ass_cue(fields.trim(), &format));
        }
    }
    cues
}

fn ass_cue(fields: &str, format: &[String]) -> Option<Cue> {
    let values: Vec<&str> = fields.splitn(format.len(), ',').collect();
    let field = |name: &str| values.get(format.iter().position(|column| column == name)?).copied();
    let time = |name: &str| {
        let found = ASS_TIME.captures(field(name)?.trim())?;
        milliseconds(&found[1], &found[2], &found[3], &format!("{:0<2}0", &found[4]))
    };
    let (start, end, text) = (time("start")?, time("end")?, field("text")?);
    // 벡터 그림(\p1 이상)은 글자가 아니므로 대사로 쓰지 않는다.
    if OVERRIDE_BLOCK.find_iter(text).any(|block| ASS_DRAWING.is_match(block.as_str())) {
        return None;
    }
    let plain = OVERRIDE_BLOCK.replace_all(text, "").replace("\\N", "\n").replace("\\n", "\n").replace("\\h", " ");
    Some(Cue { start, end, text: join_lines(plain.lines()) })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(input: &str) -> Subtitles {
        Subtitles::parse(input.as_bytes()).unwrap()
    }

    fn at(subtitles: &Subtitles, time_ms: i64) -> String {
        subtitles.text_at(time_ms, subtitles.default_language())
    }

    #[test]
    fn overlapping_cues_and_gaps_follow_backward_seeks() {
        let cues = read("1\n00:00:01,000 --> 00:00:04,000\nA\n\n2\n00:00:02,000 --> 00:00:03,000\nB\n\n3\n00:00:05,000 --> 00:00:06,000\nC");
        for (time, text) in [(-10, ""), (1000, "A"), (2000, "A\nB"), (3000, "A"), (4000, ""), (6000, ""), (5500, "C")] {
            assert_eq!(at(&cues, time), text, "{time}ms");
        }
    }

    #[test]
    fn korean_cues_survive_bom_overlap_and_backward_seek() {
        let subtitles = read("\u{FEFF}2\r\n00:00:02,000 --> 00:00:03,000\r\n둘\r\n\r\n1\r\n00:00:01,100 --> 00:00:04,000\r\n<i>하나</i>\r\n두 줄");
        for (time, text) in [(2000, "하나\n두 줄\n둘"), (3000, "하나\n두 줄"), (4000, ""), (1099, ""), (1100, "하나\n두 줄")] {
            assert_eq!(at(&subtitles, time), text, "{time}ms");
        }
    }

    #[test]
    fn skips_unusable_cues_instead_of_rejecting_the_file() {
        let subtitles = read("1\n00:00:01,000 --> 00:00:02,000\n하나\n \n \n2\n00:00:03,000 --> 00:00:04,000\n\n3\n00:00:05,000 --> 00:00:05,000\n길이 없음\n\n4\n00:00:06,000 --> 00:00:07,000\n넷");
        for (time, text) in [(1500, "하나"), (3500, ""), (5000, ""), (6500, "넷")] {
            assert_eq!(at(&subtitles, time), text, "{time}ms");
        }
    }

    #[test]
    fn removes_font_and_position_tags() {
        let subtitles = read("1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<font color=\"#ffff00\">노란</font> <FONT face='굴림'>글자</FONT>\n<font color=red>\n둘째 줄</font>");
        assert_eq!(at(&subtitles, 1000), "노란 글자\n둘째 줄");
    }

    #[test]
    fn rejects_unreadable_subtitles_and_allows_the_exact_byte_limit() {
        let mut full = "1\n00:00:00,000 --> 00:00:01,000\nA".to_string();
        full.extend(std::iter::repeat_n(' ', MAX_BYTES - full.len()));
        assert_eq!(at(&read(&full), 0), "A");
        full.push(' ');
        assert!(Subtitles::parse(full.as_bytes()).is_none());
        assert!(Subtitles::parse("본문만".as_bytes()).is_none());
        assert!(Subtitles::parse(&[0xFF]).is_none());
        assert!(Subtitles::parse(&[]).is_none());
    }

    #[test]
    fn reads_web_vtt_cues_without_header_notes_or_tags() {
        let subtitles = read("\u{FEFF}WEBVTT - 한국어\n\nNOTE 설명은\n보이지 않는다\n\nSTYLE\n::cue { color: yellow }\n\nintro\n00:01.000 --> 00:02.500 align:start line:10%\n<v 민수>안녕</v> &amp; <c.yellow>반가워</c>\n\n01:00:00.000 --> 01:00:01.000\n<i>한 시간</i><00:00:00.500> 뒤");
        assert_eq!(at(&subtitles, 1_000), "안녕 & 반가워");
        assert_eq!(at(&subtitles, 2_500), "");
        assert_eq!(at(&subtitles, 3_600_500), "한 시간 뒤");
    }

    #[test]
    fn reads_sami_in_korean_and_ends_each_line_at_the_next_sync() {
        let subtitles = read("<SAMI><HEAD><STYLE TYPE=\"text/css\"><!--\n.ENCC { Name: English; lang: en-US; }\n.KRCC { Name: Korean; lang: ko-KR; }\n--></STYLE></HEAD><BODY>\n<SYNC Start=1000><P Class=ENCC>Hello<P Class=KRCC>안녕<br>하세요\n<SYNC Start=\"2500\"><P Class=ENCC>&nbsp;<P Class=KRCC>&nbsp;\n<SYNC Start=4000><P Class=KRCC><font color=\"#ffff00\">마지막</font> &lt;끝&gt;\n</BODY></SAMI>");
        for (time, text) in [(999, ""), (1_000, "안녕\n하세요"), (2_500, ""), (4_000, "마지막 <끝>"), (9_000, "")] {
            assert_eq!(at(&subtitles, time), text, "{time}ms");
        }
    }

    #[test]
    fn declared_language_wins_even_with_opaque_class_names() {
        let subtitles = read("<SAMI><HEAD><STYLE>.L1 { lang: en-US; } .L2 { lang: ko-KR; }</STYLE></HEAD><BODY><SYNC Start=0><P Class=L1>Hello<P Class=L2>안녕</BODY></SAMI>");
        assert_eq!(at(&subtitles, 0), "안녕");
        let languages = subtitles.languages();
        assert_eq!(languages.iter().map(|language| language.label.as_str()).collect::<Vec<_>>(), ["영어", "한국어"]);
        assert_eq!(subtitles.text_at(0, &languages[0].id), "Hello");
    }

    #[test]
    fn format_markers_in_srt_dialogue_are_preserved() {
        let text = "[Events]\n<SAMI>를 입력하세요";
        assert_eq!(at(&read(&format!("1\n00:00:00,000 --> 00:00:01,000\n{text}")), 500), text);
    }

    #[test]
    fn sami_without_korean_uses_the_first_language() {
        let subtitles = read("<SAMI><BODY><SYNC Start=0><P Class=ENCC>Hi<P Class=JPCC>やあ<SYNC Start=1000><P Class=ENCC>&nbsp;<P Class=JPCC>&nbsp;</BODY></SAMI>");
        assert_eq!(at(&subtitles, 500), "Hi");
    }

    #[test]
    fn reads_ass_dialogue_and_skips_comments_and_drawings() {
        let subtitles = read("[Script Info]\nScriptType: v4.00+\n\n[V4+ Styles]\nFormat: Name, Fontname\nStyle: Default,Arial\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nComment: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,메모\nDialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\an8}첫 줄,\\N쉼표 포함\\h끝\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\p1}m 0 0 l 10 10{\\p0}\nDialogue: 0,1:00:00.10,1:00:01.00,Default,,0,0,0,,한 시간");
        assert_eq!(at(&subtitles, 1_000), "첫 줄,\n쉼표 포함 끝");
        assert_eq!(at(&subtitles, 2_500), "");
        assert_eq!(at(&subtitles, 3_600_100), "한 시간");
    }

    #[test]
    fn reads_korean_windows_and_utf16_encodings() {
        // '똠'은 EUC-KR에 없고 CP949에만 있는 글자다.
        let srt = "1\r\n00:00:01,000 --> 00:00:02,000\r\n똠방각하\r\n";
        let (cp949, _, failed) = EUC_KR.encode(srt);
        assert!(!failed);
        assert_eq!(at(&Subtitles::parse(&cp949).unwrap(), 1_000), "똠방각하");
        let utf16: Vec<u8> = [0xFF, 0xFE].into_iter().chain(srt.encode_utf16().flat_map(u16::to_le_bytes)).collect();
        assert_eq!(at(&Subtitles::parse(&utf16).unwrap(), 1_000), "똠방각하");
    }
}
