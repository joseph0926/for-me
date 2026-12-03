import AppKit
import Carbon

/// 전용 시험 창에서만 F16을 읽기 전용 전환에 연결한다.
enum GhosttyTrial {
    static let bundleID = "com.mitchellh.ghostty"
    static let version = "1.4.0"

    static func permits(bundle: String?, version: String?) -> Bool {
        bundle == bundleID && version == Self.version
    }

    static func shouldPrime(previous: String?, current: String?) -> Bool {
        previous == "com.apple.keylayout.ABC" && current == "com.apple.inputmethod.Korean.2SetKorean"
    }

    static func supported(_ app: NSRunningApplication) -> Bool {
        guard let url = app.bundleURL,
              let data = try? Data(contentsOf: url.appendingPathComponent("Contents/Info.plist")),
              let plist = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] else { return false }
        return permits(bundle: app.bundleIdentifier, version: plist["CFBundleShortVersionString"] as? String)
    }

    static func inputID() -> String? {
        guard let input = TISCopyCurrentKeyboardInputSource()?.takeRetainedValue(),
              let value = TISGetInputSourceProperty(input, kTISPropertyInputSourceID) else { return nil }
        return Unmanaged<CFString>.fromOpaque(value).takeUnretainedValue() as String
    }

    private static func marker(_ pid: pid_t) -> URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("termkeys-ghostty-test-" + String(pid))
    }

    static func isTrial(_ pid: pid_t) -> Bool {
        guard let date = NSRunningApplication(processIdentifier: pid)?.launchDate,
              let stored = try? String(contentsOf: marker(pid), encoding: .utf8) else { return false }
        return stored == String(date.timeIntervalSince1970)
    }

    static func run(useDeletion: Bool = false) throws {
        guard let original = NSWorkspace.shared.frontmostApplication, supported(original),
              let url = original.bundleURL else {
            throw TermKeysError("시험을 시작하려면 Ghostty 1.4.0을 앞으로 가져오세요. 다른 앱과 버전에서는 비활성입니다.")
        }
        guard CGPreflightPostEventAccess() else {
            _ = CGRequestPostEventAccess()
            throw TermKeysError("시험 키를 보낼 권한이 없습니다. 손쉬운 사용에서 TermKeys의 권한을 확인하세요.")
        }
        guard let executable = Bundle.main.executableURL else { throw TermKeysError("시험 실행 파일을 찾지 못했습니다.") }
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("termkeys-trial-" + UUID().uuidString)
        try privateDirectory(directory)
        defer { try? FileManager.default.removeItem(at: directory) }
        let result = directory.appendingPathComponent("result")
        let config = NSWorkspace.OpenConfiguration()
        config.createsNewApplicationInstance = true
        config.activates = true
        config.arguments = [
            "--window-save-state=never", "--quit-after-last-window-closed=true",
            "--keybind=f16=toggle_readonly",
            "-e", executable.path, "ghostty-trial-input", directory.path
        ]
        if useDeletion { try Data().write(to: directory.appendingPathComponent("deletion")) }
        let existing = Set(NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).map(\.processIdentifier))
        var launch: Result<NSRunningApplication, Error>?
        NSWorkspace.shared.openApplication(at: url, configuration: config) { app, error in
            if let app { launch = .success(app) }
            else { launch = .failure(error ?? TermKeysError("Ghostty 시험 창을 열 수 없습니다.")) }
        }
        let launchDeadline = ProcessInfo.processInfo.systemUptime + 10
        while launch == nil && ProcessInfo.processInfo.systemUptime < launchDeadline { step() }
        guard let launch else { throw TermKeysError("시험 창 시작 시간이 초과됐습니다.") }
        let trial = try launch.get()
        guard !existing.contains(trial.processIdentifier), supported(trial) else {
            throw TermKeysError("별도의 Ghostty 1.4.0 시험 프로세스를 확인하지 못했습니다.")
        }
        guard let launched = trial.launchDate else { throw TermKeysError("시험 프로세스의 시작 시각을 확인하지 못했습니다.") }
        let marker = marker(trial.processIdentifier)
        try String(launched.timeIntervalSince1970).write(to: marker, atomically: true, encoding: .utf8)
        defer { try? FileManager.default.removeItem(at: marker) }
        func focused() -> Bool {
            !trial.isTerminated && NSWorkspace.shared.frontmostApplication?.processIdentifier == trial.processIdentifier
        }
        var previous: String?
        var sent = 0
        var calibrated = false
        let deadline = ProcessInfo.processInfo.systemUptime + 180
        while !trial.isTerminated && ProcessInfo.processInfo.systemUptime < deadline {
            step()
            if let outcome = try? String(contentsOf: result, encoding: .utf8) {
                print("시험 결과 " + outcome + ", 한영 전환 조작 요청 " + String(sent) + "회")
                guard outcome == "세 번 일치", sent == 3 else { throw TermKeysError("자동 입력 시험을 통과하지 못했습니다.") }
                return
            }
            guard focused() else { previous = nil; continue }
            let current = inputID()
            defer { previous = current }
            // 처음과 끝의 숫자도 확인해, 시험 키가 전혀 도착하지 않은 경우를 차단 성공과 구별한다.
            if !calibrated {
                guard FileManager.default.fileExists(atPath: directory.appendingPathComponent("ready").path) else { continue }
                let calibration = useDeletion ? [kVK_ANSI_1, kVK_ANSI_3, kVK_ANSI_4]
                    : [kVK_ANSI_1, kVK_F16, kVK_ANSI_2, kVK_F16, kVK_ANSI_3, kVK_ANSI_4]
                try send(calibration.map(CGKeyCode.init), to: trial, focused: focused)
                calibrated = true
                continue
            }
            guard FileManager.default.fileExists(atPath: directory.appendingPathComponent("armed").path),
                  shouldPrime(previous: previous, current: current) else { continue }
            let keys = useDeletion ? [kVK_ANSI_G, kVK_Delete] : [kVK_F16, kVK_ANSI_G, kVK_F16]
            try send(keys.map(CGKeyCode.init), to: trial, focused: focused)
            sent += 1
        }
        throw TermKeysError("시험 창을 닫았거나 시험 시간이 끝났습니다.")
    }

    private static func step() {
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.005))
    }

    private static func send(_ keys: [CGKeyCode], to app: NSRunningApplication, focused: () -> Bool) throws {
        let events = try keys.flatMap { key -> [CGEvent] in
            guard let pair = keyPair(key: key, flags: []) else { throw TermKeysError("시험 키를 만들지 못했습니다.") }
            return pair
        }
        guard focused(), supported(app), CGPreflightPostEventAccess(), focused() else {
            throw TermKeysError("시험 창의 앱, 버전, 초점 또는 입력 권한이 바뀌었습니다. 다시 확인해야 합니다.")
        }
        // 시스템 전체로 보내지 않는다. 시작할 때 만든 전용 프로세스에만 순서대로 전달한다.
        for event in events { event.postToPid(app.processIdentifier) }
    }

    static func receive(in directory: URL) throws {
        let manager = FileManager.default
        guard directory.deletingLastPathComponent().resolvingSymlinksInPath().path == manager.temporaryDirectory.resolvingSymlinksInPath().path,
              directory.lastPathComponent.hasPrefix("termkeys-trial-"), isatty(STDIN_FILENO) == 1 else {
            throw TermKeysError("전용 시험 창을 확인하지 못했습니다.")
        }
        func finish(_ message: String) throws {
            try message.write(to: directory.appendingPathComponent("result"), atomically: true, encoding: .utf8)
            print(message)
            Thread.sleep(forTimeInterval: 1)
        }
        func readTestLine() -> String? {
            var input = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
            let end = ProcessInfo.processInfo.systemUptime + 180
            while manager.fileExists(atPath: directory.path), ProcessInfo.processInfo.systemUptime < end {
                let ready = poll(&input, 1, 250)
                if ready > 0 { return readLine() }
                if ready < 0 && errno != EINTR { return nil }
            }
            return nil
        }
        print("준비되면 Return을 누르세요. 이 줄에 적힌 내용은 시험에 포함하지 않습니다.")
        guard readTestLine() != nil else { try finish("준비 입력이 종료됨"); return }
        print("입력 경로 확인 중입니다. 1/3 안내가 뜨면 시작하세요.")
        let calibration = try calibrate(in: directory)
        guard calibration == "통과" else { try finish(calibration); return }
        try Data().write(to: directory.appendingPathComponent("armed"))
        for number in 1...3 {
            print("\(number)/3. 영문 abc → 한영키 → 한글 → Return. 띄어쓰기 없이 입력하세요.")
            let outcome = try editedLine(in: directory)
            guard outcome == 0 else {
                let reasons: [Int32: String] = [1: "기대 문구 불일치", 2: "첫 음절 분리", 3: "abc 뒤 공백 한 칸",
                                                4: "빈 줄", 5: "편집 입력 중단", 6: "한글 앞에 ㅎ 한 개 남음",
                                                7: "끝에 공백", 8: "끝 음절 누락", 9: "보이지 않는 제어 문자 포함"]
                try finish("\(number)/3 " + (reasons[outcome] ?? "편집 입력 오류"))
                return
            }
        }
        try finish("세 번 일치")
    }

    /// 실제 zsh 줄 편집기를 사용한다. 입력한 줄은 명령으로 실행하거나 기록하지 않는다.
    private static func editedLine(in directory: URL) throws -> Int32 {
        guard let executable = Bundle.main.executableURL else { throw TermKeysError("시험 실행 파일을 찾지 못했습니다.") }
        let arguments = ["/bin/zsh", "-df", "-c", """
        line=''
        vared line || exit 5
        print -rn -- "${line[1,128]}" | "$1" ghostty-trial-check
        """, "termkeys", executable.path]
        // vared가 현재 터미널을 읽도록 시험 입력기와 같은 전면 프로세스 그룹을 상속한다.
        let strings = arguments.map { strdup($0) }
        defer { strings.forEach { free($0) } }
        guard strings.allSatisfy({ $0 != nil }) else { throw TermKeysError("줄 편집기 인자를 만들지 못했습니다.") }
        var argv = strings + [nil]
        var pid: pid_t = 0
        guard posix_spawn(&pid, "/bin/zsh", nil, nil, &argv, environ) == 0 else {
            throw TermKeysError("시험용 zsh 줄 편집기를 시작하지 못했습니다.")
        }
        var status: Int32 = 0
        let end = ProcessInfo.processInfo.systemUptime + 180
        while FileManager.default.fileExists(atPath: directory.path) && ProcessInfo.processInfo.systemUptime < end {
            let reaped = waitpid(pid, &status, WNOHANG)
            if reaped == pid { return status & 0x7f == 0 ? (status >> 8) & 0xff : 5 }
            if reaped < 0 && errno != EINTR { return 5 }
            Thread.sleep(forTimeInterval: 0.05)
        }
        kill(pid, SIGKILL)
        while waitpid(pid, &status, 0) < 0 && errno == EINTR {}
        return 5
    }

    static func classify(_ line: String) -> Int32 {
        // Swift 문자열 비교는 같은 음절의 완성형과 정준 분해형을 동등하게 처리한다.
        switch line {
        case "abc한글": return 0
        case "abcㅎㅏㄴ글": return 2
        case "abc 한글": return 3
        case "": return 4
        case "abcㅎ한글": return 6
        case "abc한글 ": return 7
        case "abc한": return 8
        default: return line.unicodeScalars.contains { CharacterSet.controlCharacters.contains($0) } ? 9 : 1
        }
    }

    private static func calibrate(in directory: URL) throws -> String {
        var original = termios()
        guard tcgetattr(STDIN_FILENO, &original) == 0 else { throw TermKeysError("시험 입력 설정을 읽지 못했습니다.") }
        var raw = original
        cfmakeraw(&raw)
        guard tcsetattr(STDIN_FILENO, TCSANOW, &raw) == 0 else { throw TermKeysError("시험 입력을 준비하지 못했습니다.") }
        defer { _ = tcsetattr(STDIN_FILENO, TCSANOW, &original) }
        try Data().write(to: directory.appendingPathComponent("ready"))
        var received: [UInt8] = []
        var input = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
        let deadline = ProcessInfo.processInfo.systemUptime + 12
        while ProcessInfo.processInfo.systemUptime < deadline && received.count < 64 {
            let count = poll(&input, 1, 100)
            if count == 0 { continue }
            var byte: UInt8 = 0
            guard count > 0, read(STDIN_FILENO, &byte, 1) == 1 else { break }
            received.append(byte)
            if byte == 52 { break }
        }
        if received == Array("134".utf8) { return "통과" }
        if received.isEmpty { return "준비 실패. 시험 입력이 도착하지 않음" }
        if received == Array("1234".utf8) { return "준비 실패. 읽기 전용에서 2가 전달됨" }
        let matched = "1234".utf8.filter { received.contains($0) }
        return "준비 실패. 수신 바이트 " + String(received.count) + "개, 확인한 시험 숫자 " + String(decoding: matched, as: UTF8.self)
    }
}
