import AppKit
import Carbon

/// 입력 직전에 실행 버전과 현재 터미널의 UUID를 Ghostty에 조회한다.
struct GhosttyCommands {
    typealias Descriptor = NSAppleEventDescriptor
    let pid: pid_t

    private func code(_ name: String) -> UInt32 {
        name.utf8.reduce(0) { ($0 << 8) | UInt32($1) }
    }

    private func object(_ type: String, form: String, key: Descriptor, in parent: Descriptor) throws -> Descriptor {
        let record = Descriptor.record()
        record.setDescriptor(Descriptor(typeCode: code(type)), forKeyword: UInt32(keyAEDesiredClass))
        record.setDescriptor(Descriptor(enumCode: code(form)), forKeyword: UInt32(keyAEKeyForm))
        record.setDescriptor(key, forKeyword: UInt32(keyAEKeyData))
        record.setDescriptor(parent, forKeyword: UInt32(keyAEContainer))
        guard let result = record.coerce(toDescriptorType: typeObjectSpecifier) else { throw TermKeysError("탭 식별 요청을 만들지 못했습니다.") }
        return result
    }

    private func property(_ name: String, of parent: Descriptor) throws -> Descriptor {
        try object("prop", form: "prop", key: Descriptor(typeCode: code(name)), in: parent)
    }

    private func read(_ value: Descriptor) throws -> Descriptor {
        let event = Descriptor(eventClass: code("core"), eventID: code("getd"), targetDescriptor: Descriptor(processIdentifier: pid),
                               returnID: AEReturnID(kAutoGenerateReturnID), transactionID: AETransactionID(kAnyTransactionID))
        event.setParam(value, forKeyword: keyDirectObject)
        let reply = try event.sendEvent(options: [.waitForReply, .neverInteract], timeout: 0.3)
        let error = reply.paramDescriptor(forKeyword: keyErrorNumber)?.int32Value ?? 0
        guard error == 0, let result = reply.paramDescriptor(forKeyword: keyDirectObject) else {
            throw TermKeysError("Ghostty 자동화 응답 오류 (\(error))")
        }
        return result
    }

    func runtimeVersion() throws -> String? {
        try read(property("vers", of: .null())).stringValue
    }

    func focusedID() throws -> String {
        let window = try property("GFWn", of: .null())
        let tab = try property("GWsT", of: window)
        let surface = try property("GTfT", of: tab)
        guard let id = try read(property("ID  ", of: surface)).stringValue,
              UUID(uuidString: id) != nil else { throw TermKeysError("현재 Ghostty 탭을 확인하지 못했습니다.") }
        return id
    }

}

final class GhosttyInput {
    private let accessibility: AccessibilityClient
    private var app: NSRunningApplication?
    private var source: String?
    private var token: NSObjectProtocol?
    private var lastResult = "한영 전환 대기"
    private var requests = 0
    private var lastPermissionCheck = Date.distantPast
    private var runtimeOK = false

    init(accessibility: AccessibilityClient) {
        self.accessibility = accessibility
    }
    deinit { stop() }

    func stop() {
        if let token { DistributedNotificationCenter.default().removeObserver(token) }
        token = nil
        app = nil
        source = nil
        runtimeOK = false
        lastPermissionCheck = .distantPast
    }

    func watch(_ candidate: NSRunningApplication) -> String {
        if app != candidate {
            stop()
            app = candidate
        }
        guard GhosttyTrial.supported(candidate) else {
            stop()
            return "Ghostty 버전이 달라 한글 입력 보완을 껐습니다. 재검증이 필요합니다."
        }
        if !runtimeOK {
            guard Date().timeIntervalSince(lastPermissionCheck) >= 5 else { return lastResult }
            lastPermissionCheck = Date()
            do {
                runtimeOK = try GhosttyCommands(pid: candidate.processIdentifier).runtimeVersion() == GhosttyTrial.version
                lastResult = runtimeOK ? "한영 전환 대기" : "실행 중인 Ghostty 버전이 달라 재검증이 필요합니다."
            } catch {
                lastResult = "Ghostty 자동화 조회 실패 (\((error as NSError).code)). 시스템 설정의 자동화 권한을 확인하세요."
            }
            guard runtimeOK else { return lastResult }
        }
        if token == nil {
            source = GhosttyTrial.inputID()
            token = DistributedNotificationCenter.default().addObserver(
                forName: Notification.Name(kTISNotifySelectedKeyboardInputSourceChanged as String),
                object: nil, queue: .main
            ) { [weak self] _ in self?.sourceChanged() }
        }
        return "\(lastResult) (지우기 방식 전송 \(requests)회)"
    }

    private func element(_ value: CFTypeRef?) -> AXUIElement? {
        guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }

    private func terminalFocus(_ pid: pid_t) -> AXUIElement? {
        let root = AXUIElementCreateApplication(pid)
        guard let input = element(accessibility.attribute(root, kAXFocusedUIElementAttribute)),
              accessibility.attribute(input, kAXRoleAttribute) as? String == kAXTextAreaRole,
              accessibility.attribute(input, kAXHelpAttribute) as? String == "Terminal content area",
              let window = element(accessibility.attribute(input, kAXWindowAttribute)),
              accessibility.attribute(window, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole else { return nil }
        return input
    }

    private func children(_ element: AXUIElement) -> [AXUIElement] {
        accessibility.attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? []
    }

    private func readonlyItem(_ pid: pid_t) -> AXUIElement? {
        guard let bar = element(accessibility.attribute(AXUIElementCreateApplication(pid), kAXMenuBarAttribute)),
              let view = children(bar).first(where: { accessibility.attribute($0, kAXTitleAttribute) as? String == "View" }),
              let menu = children(view).first,
              let item = children(menu).first(where: { accessibility.attribute($0, kAXTitleAttribute) as? String == "Terminal Read-only" }),
              accessibility.attribute(item, kAXEnabledAttribute) as? Bool == true else { return nil }
        return item
    }

    private func isReadonly(_ item: AXUIElement) -> Bool? {
        guard accessibility.setTimeout(item, 0.05) == .success else { return nil }
        var mark: CFTypeRef?
        switch accessibility.copyAttribute(item, kAXMenuItemMarkCharAttribute as CFString, &mark) {
        case .noValue: return false
        case .success: return (mark as? String).map { !$0.isEmpty }
        default: return nil
        }
    }

    private func sourceChanged() {
        let current = GhosttyTrial.inputID()
        let previous = source
        source = current
        guard GhosttyTrial.shouldPrime(previous: previous, current: current), let app,
              !app.isTerminated, NSWorkspace.shared.frontmostApplication == app, GhosttyTrial.supported(app),
              AXIsProcessTrusted(), CGPreflightPostEventAccess() else { return }
        let pid = app.processIdentifier
        guard !GhosttyTrial.isTrial(pid), let input = terminalFocus(pid),
              let item = readonlyItem(pid) else {
            lastResult = "본문 또는 읽기 전용 상태를 확인할 수 없어 건너뜀"
            return
        }
        let commands = GhosttyCommands(pid: pid)
        do {
            let id = try commands.focusedID()
            guard let readonly = isReadonly(item) else { lastResult = "읽기 전용 상태를 확인할 수 없어 건너뜀"; return }
            guard !readonly else { lastResult = "이미 읽기 전용인 탭에서 건너뜀"; return }
            guard let events = Self.primingEvents(), try commands.focusedID() == id, terminalFocus(pid) == input,
                  GhosttyTrial.inputID() == current, NSWorkspace.shared.frontmostApplication == app else { return }
            // 네 이벤트를 모두 준비한 다음 같은 Ghostty 프로세스에 연달아 보낸다.
            for event in events { event.postToPid(pid) }
            requests += 1
            lastResult = "자음과 지우기 키 전송 요청"
        } catch {
            lastResult = "현재 Ghostty 탭 확인 실패로 키 전송 생략"
        }
    }

    static func primingEvents() -> [CGEvent]? {
        guard let consonant = keyPair(key: CGKeyCode(kVK_ANSI_G), flags: []),
              let backspace = keyPair(key: CGKeyCode(kVK_Delete), flags: []) else { return nil }
        return consonant + backspace
    }
}
