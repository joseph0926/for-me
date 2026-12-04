import AppKit

enum GhosttyNoticeState {
    case ready, visible(until: TimeInterval), shown

    enum Action { case show, hide }

    mutating func update(secureInput: Bool, canDisplay: Bool, now: TimeInterval) -> Action? {
        switch self {
        case .ready:
            guard secureInput && canDisplay else { return nil }
            self = .visible(until: now + 5)
            return .show
        case .visible(let until):
            guard !secureInput || !canDisplay || now >= until else { return nil }
            self = secureInput ? .shown : .ready
            return .hide
        case .shown:
            if !secureInput { self = .ready }
            return nil
        }
    }
}

final class GhosttyNotice {
    private var state = GhosttyNoticeState.ready
    private var panel: NSPanel?

    func update(secureInput: Bool, ghosttyFocused: Bool) {
        let screen = ghosttyFocused ? NSScreen.main : nil
        let action = state.update(secureInput: secureInput, canDisplay: screen != nil,
                                  now: ProcessInfo.processInfo.systemUptime)
        switch action {
        case .show:
            if let screen { show(in: screen.visibleFrame) }
        case .hide:
            panel?.orderOut(nil)
            panel = nil
        case nil:
            break
        }
    }

    private func show(in available: NSRect) {
        let title = NSTextField(labelWithString: "보안 키보드 입력이 켜져 있습니다")
        title.font = .boldSystemFont(ofSize: NSFont.systemFontSize)
        let message = NSTextField(wrappingLabelWithString:
            "Ghostty에서 한글 첫 글자가 갈라질 수 있습니다. 기본 터미널이 열려 있다면 확인해 주세요.")
        let stack = NSStackView(views: [title, message])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 4
        stack.edgeInsets = NSEdgeInsets(top: 12, left: 16, bottom: 12, right: 16)
        message.widthAnchor.constraint(equalToConstant: min(280, max(1, available.width - 64))).isActive = true

        let size = stack.fittingSize
        let frame = NSRect(x: available.maxX - size.width - 16, y: available.maxY - size.height - 16,
                           width: size.width, height: size.height)
        let window = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel],
                             backing: .buffered, defer: false)
        window.backgroundColor = .windowBackgroundColor
        window.contentView = stack
        window.hasShadow = true
        window.level = .floating
        window.hidesOnDeactivate = false
        window.ignoresMouseEvents = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        window.orderFrontRegardless()
        panel = window
    }
}
