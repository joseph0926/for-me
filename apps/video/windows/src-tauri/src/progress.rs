// 이어보기 위치. Android 장면의 PlaybackProgress와 같은 규칙이다.
// 이동이 끝나기 전에 들어오는 옛 시각으로 저장할 위치를 덮어쓰지 않는다.
const SEEK_TOLERANCE_MS: i64 = 1_500;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Snapshot {
    pub position_ms: i64,
    pub duration_ms: i64,
}

#[derive(Debug)]
pub struct Progress {
    position_ms: i64,
    duration_ms: i64,
    pending_seek_ms: Option<i64>,
    received_time: bool,
    selected_by_user: bool,
}

impl Progress {
    pub fn new(saved_position_ms: i64) -> Progress {
        let position_ms = saved_position_ms.max(0);
        Progress {
            position_ms,
            duration_ms: 0,
            pending_seek_ms: (position_ms > 0).then_some(position_ms),
            received_time: false,
            selected_by_user: false,
        }
    }

    pub fn position_ms(&self) -> i64 {
        self.position_ms
    }

    pub fn duration_ms(&self) -> i64 {
        self.duration_ms
    }

    #[cfg(test)]
    pub fn pending_seek_ms(&self) -> Option<i64> {
        self.pending_seek_ms
    }

    pub fn update_duration(&mut self, duration_ms: i64) {
        if duration_ms <= 0 {
            return;
        }
        // 처음 연 파일의 예전 저장값만 고친다. 재생 중 고른 끝 위치는 끝 알림까지 유지한다.
        let restoring = self.duration_ms == 0 && !self.selected_by_user && !self.received_time;
        self.duration_ms = duration_ms;
        if restoring && self.position_ms >= duration_ms {
            self.position_ms = 0;
            self.pending_seek_ms = Some(0);
        }
    }

    pub fn seek(&mut self, position_ms: i64) {
        let maximum = if self.duration_ms > 0 { self.duration_ms } else { i64::MAX };
        self.position_ms = position_ms.clamp(0, maximum);
        self.pending_seek_ms = Some(self.position_ms);
        self.selected_by_user = true;
    }

    pub fn accept_time(&mut self, position_ms: i64, elapsed_playing_ms: i64) -> bool {
        if position_ms < 0 {
            return false;
        }
        if let Some(target) = self.pending_seek_ms {
            let distance = position_ms - target;
            if distance < -SEEK_TOLERANCE_MS || distance > elapsed_playing_ms + SEEK_TOLERANCE_MS {
                return false;
            }
        }
        self.pending_seek_ms = None;
        self.selected_by_user = false;
        self.position_ms = position_ms;
        self.received_time = true;
        true
    }

    pub fn finish(&mut self) {
        self.position_ms = 0;
        self.pending_seek_ms = None;
        self.selected_by_user = false;
        self.received_time = true;
    }

    // 저장해도 되는 위치. 여는 중이거나 복원에 실패했으면 None이라 예전 기록을 지킨다.
    pub fn snapshot(&self) -> Option<Snapshot> {
        (self.selected_by_user || (self.received_time && self.pending_seek_ms.is_none()))
            .then_some(Snapshot { position_ms: self.position_ms, duration_ms: self.duration_ms })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(position_ms: i64, duration_ms: i64) -> Option<Snapshot> {
        Some(Snapshot { position_ms, duration_ms })
    }

    #[test]
    fn opening_or_failed_restore_does_not_overwrite_saved_position() {
        let mut progress = Progress::new(45_000);
        assert_eq!(progress.snapshot(), None);
        assert!(!progress.accept_time(0, 0));
        assert_eq!(progress.snapshot(), None);
        assert_eq!(progress.position_ms(), 45_000);
        assert!(progress.accept_time(45_200, 0));
        assert_eq!(progress.snapshot().unwrap().position_ms, 45_200);
    }

    #[test]
    fn seeking_backwards_waits_for_the_new_position() {
        let mut progress = Progress::new(0);
        progress.update_duration(120_000);
        progress.accept_time(90_000, 0);
        progress.seek(10_000);
        assert!(!progress.accept_time(90_200, 0));
        assert_eq!(progress.snapshot(), at(10_000, 120_000));
        assert!(progress.accept_time(10_300, 0));
        assert_eq!(progress.snapshot(), at(10_300, 120_000));
    }

    #[test]
    fn delayed_time_after_backward_seek_tracks_playback_without_accepting_the_old_scene() {
        let mut progress = Progress::new(0);
        progress.update_duration(60_000);
        progress.accept_time(43_000, 0);
        progress.seek(10_000);
        assert!(!progress.accept_time(43_300, 2_500));
        assert!(!progress.accept_time(0, 2_500));
        assert!(progress.accept_time(12_500, 2_500));
        assert_eq!(progress.snapshot(), at(12_500, 60_000));
    }

    #[test]
    fn repeated_duration_keeps_the_selected_endpoint_until_playback_ends() {
        let mut progress = Progress::new(0);
        progress.update_duration(60_000);
        progress.seek(60_000);
        progress.update_duration(60_000);
        assert_eq!(progress.pending_seek_ms(), Some(60_000));
        assert_eq!(progress.snapshot(), at(60_000, 60_000));
        progress.finish();
        assert_eq!(progress.snapshot(), at(0, 60_000));
    }

    #[test]
    fn saved_position_outside_file_starts_from_beginning() {
        let mut progress = Progress::new(90_000);
        progress.update_duration(60_000);
        assert_eq!(progress.pending_seek_ms(), Some(0));
        assert!(progress.accept_time(0, 0));
        assert_eq!(progress.snapshot().unwrap().position_ms, 0);
    }

    #[test]
    fn invalid_time_does_not_become_a_stored_position() {
        let mut progress = Progress::new(0);
        assert!(!progress.accept_time(-1, 0));
        assert_eq!(progress.snapshot(), None);
    }

    #[test]
    fn paused_seek_is_saved_without_waiting_for_a_time_event() {
        let mut progress = Progress::new(0);
        progress.update_duration(30_000);
        progress.accept_time(14_000, 0);
        progress.seek(5_000);
        assert_eq!(progress.snapshot(), at(5_000, 30_000));
        assert!(!progress.accept_time(14_200, 0));
        assert_eq!(progress.snapshot(), at(5_000, 30_000));
    }

    #[test]
    fn latest_selected_position_survives_closing_during_repeated_seeks() {
        let mut progress = Progress::new(12_000);
        progress.update_duration(30_000);
        progress.seek(5_000);
        progress.seek(20_000);
        assert!(!progress.accept_time(5_000, 0));
        let reopened = Progress::new(progress.snapshot().unwrap().position_ms);
        assert_eq!(reopened.pending_seek_ms(), Some(20_000));
        assert_eq!(reopened.snapshot(), None);
    }

    #[test]
    fn seeking_after_completion_keeps_the_selected_position() {
        let mut progress = Progress::new(0);
        progress.update_duration(30_000);
        progress.finish();
        progress.seek(5_000);
        assert_eq!(progress.snapshot(), at(5_000, 30_000));
        assert_eq!(progress.pending_seek_ms(), Some(5_000));
    }
}
