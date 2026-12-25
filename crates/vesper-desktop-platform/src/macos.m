#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <Carbon/Carbon.h>
#import <AVFoundation/AVFoundation.h>
#include <sys/sysctl.h>
#include <math.h>
#import "projects.m"

// This is a separately owned NSPanel, not an isa replacement of TaoWindow.
// Its WebView remains associated with Tauri for IPC. Geometry/show/hide are
// exclusively owned here; the hidden original window keeps its delegate/view.
@interface TDPanel : NSPanel
@property (strong) NSEvent *dragMouseDown;
@property BOOL userPositioned;
@property BOOL dragging;
@end
@implementation TDPanel
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
- (void)sendEvent:(NSEvent *)event {
    if (event.type == NSEventTypeLeftMouseDown) self.dragMouseDown = event;
    if (event.type == NSEventTypeLeftMouseUp) self.dragMouseDown = nil;
    [super sendEvent:event];
}
@end
static TDPanel *panel;
static NSWindow *originalWindow;
static NSView *originalContent;
static AXUIElementRef target;
static pid_t targetPID;
static CFRange targetSelection;
static uint64_t targetToken;
// Cells carry no text selection: the selected cell itself is the destination.
static bool targetIsCell;
// No field could be confirmed (issue #120): the app draws its own text area or
// exposes none through Accessibility. The destination is then the frontmost
// app itself; `target` stays NULL and nothing is ever read from it.
static bool targetUnconfirmed, targetUnconfirmedSawFocus, targetTerminal;
static id pasteAccessibilityObserver;
// Opt-in read-back of one paste (docs/personalization/app-learning.md): the
// field and where the pasted text began. Only that span is ever read.
static AXUIElementRef receipt;
static pid_t receiptPID;
static CFIndex receiptLocation;
static CFIndex receiptLength;
static uint64_t receiptToken;
static bool receiptsEnabled;
// While a receipt is pending the field is watched (issue #410) so a fix made
// in a chat box is kept after Return empties it. Only the latest non-empty
// span is held, in memory, until the receipt is read or cleared.
static AXObserverRef receiptObserver;
static NSTimer *receiptPoll;
static NSString *receiptSnapshot;
static CFAbsoluteTime receiptWatchStarted;
static bool receiptNotified;
static bool receiptPolled;
static bool receiptFinished;
static void (*receiptFinishedHandler)(uint64_t);
void td_receipt_clear(void);
static void receiptStartWatching(void);
static NSMutableArray<NSRunningApplication *> *preparedPasteApplications;

// Electron exposes its editable tree asynchronously after this documented
// request. Prepare on activation, before the user starts dictating. Sending
// true again restarts Electron's debounce, so retain one success per live app.
// Do not read field contents, poll, or disable another client's accessibility.
static void preparePasteApplication(NSRunningApplication *application) {
    if (![NSThread isMainThread] || !pasteAccessibilityObserver || !application || application.terminated ||
        application.processIdentifier == getpid() || !AXIsProcessTrusted()) return;
    NSIndexSet *terminated = [preparedPasteApplications indexesOfObjectsPassingTest:
        ^BOOL(NSRunningApplication *candidate, NSUInteger index, BOOL *stop) {
            (void)index; (void)stop;
            return candidate.terminated;
        }];
    [preparedPasteApplications removeObjectsAtIndexes:terminated];
    if ([preparedPasteApplications containsObject:application] ||
        preparedPasteApplications.count >= 64) return;
    AXUIElementRef app = AXUIElementCreateApplication(application.processIdentifier);
    if (!app) return;
    AXUIElementSetMessagingTimeout(app, 0.15f);
    Boolean settable = false;
    if (AXUIElementIsAttributeSettable(app, CFSTR("AXManualAccessibility"), &settable)
            == kAXErrorSuccess && settable &&
        AXUIElementSetAttributeValue(app, CFSTR("AXManualAccessibility"), kCFBooleanTrue)
            == kAXErrorSuccess) {
        [preparedPasteApplications addObject:application];
    }
    CFRelease(app);
}

void td_paste_access_enabled(bool enabled) {
    if (![NSThread isMainThread]) return;
    NSNotificationCenter *center = NSWorkspace.sharedWorkspace.notificationCenter;
    if (!enabled) {
        if (pasteAccessibilityObserver) [center removeObserver:pasteAccessibilityObserver];
        pasteAccessibilityObserver = nil;
        // Keep successful requests across preference toggles: enabling again
        // must not restart an in-flight provider's readiness delay.
        return;
    }
    if (!preparedPasteApplications) preparedPasteApplications = [NSMutableArray array];
    if (!pasteAccessibilityObserver) {
        pasteAccessibilityObserver = [center addObserverForName:NSWorkspaceDidActivateApplicationNotification
            object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *notification) {
                preparePasteApplication(notification.userInfo[NSWorkspaceApplicationKey]);
            }];
    }
    preparePasteApplication(NSWorkspace.sharedWorkspace.frontmostApplication);
}

static NSArray<NSPasteboardItem *> *pendingClipboard;
static NSInteger pendingOwnership;
static bool restoreSnapshot(NSPasteboard *board, NSInteger ownership, NSArray<NSPasteboardItem *> *saved) {
    if (board.changeCount != ownership) return false;
    [board clearContents];
    return saved.count == 0 || [board writeObjects:saved];
}
static void restoreClipboard(void) {
    if (!pendingClipboard) return;
    restoreSnapshot(NSPasteboard.generalPasteboard, pendingOwnership, pendingClipboard);
    pendingClipboard = nil;
}

bool td_panel_init(void *view) {
    if (![NSThread isMainThread] || !view) return false;
    if (panel) return true;
    NSView *nativeView = (__bridge NSView *)view;
    originalWindow = nativeView.window;
    originalContent = originalWindow.contentView;
    if (!originalWindow || !originalContent) return false;
    NSRect frame = NSMakeRect(0, 0, 396, 192);
    panel = [[TDPanel alloc] initWithContentRect:frame
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    panel.releasedWhenClosed = NO;
    panel.floatingPanel = YES;
    panel.hidesOnDeactivate = NO;
    panel.becomesKeyOnlyIfNeeded = YES;
    panel.level = NSFloatingWindowLevel;
    panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorFullScreenAuxiliary;
    panel.opaque = NO;
    panel.backgroundColor = NSColor.clearColor;
    panel.hasShadow = NO;
    panel.movable = YES;
    panel.movableByWindowBackground = NO;
    [originalWindow orderOut:nil];
    [originalWindow makeFirstResponder:nil];
    originalWindow.contentView = [[NSView alloc] initWithFrame:frame];
    originalContent.frame = frame;
    panel.contentView = originalContent;
    return true;
}
static NSRect frameWithinScreen(NSRect frame, NSRect available) {
    frame.origin.x = MAX(NSMinX(available), MIN(frame.origin.x, NSMaxX(available) - frame.size.width));
    frame.origin.y = MAX(NSMinY(available), MIN(frame.origin.y, NSMaxY(available) - frame.size.height));
    return frame;
}
static bool validDragEvent(NSEvent *event) {
    return event && event.type == NSEventTypeLeftMouseDown && event.windowNumber == panel.windowNumber
        && NSProcessInfo.processInfo.systemUptime - event.timestamp >= 0
        && NSProcessInfo.processInfo.systemUptime - event.timestamp < 1;
}
bool td_panel_is_dragging(void) {
    if (![NSThread isMainThread]) return false;
    // Window Server owns the gesture and may consume mouse-up entirely.
    if (!panel.visible || !(NSEvent.pressedMouseButtons & 1)) panel.dragging = NO;
    return panel.dragging;
}
bool td_panel_start_drag(void) {
    if (![NSThread isMainThread] || !panel.visible || td_panel_is_dragging()) return false;
    NSEvent *event = panel.dragMouseDown;
    panel.dragMouseDown = nil;
    // A delayed IPC after a quick click must not start a stale drag gesture.
    if (!validDragEvent(event) || !(NSEvent.pressedMouseButtons & 1)) return false;
    panel.dragging = YES;
    panel.userPositioned = YES;
    // Returns immediately, before the user finishes moving the panel.
    [panel performWindowDragWithEvent:event];
    return true;
}
void td_panel_resize(double width, double height) {
    if (![NSThread isMainThread] || !panel || !isfinite(width) || !isfinite(height) ||
        width < 120 || width > 600 || height < 64 || height > 400) return;
    NSRect frame = panel.frame;
    CGFloat centerX = NSMidX(frame);
    frame.size = NSMakeSize(width, height);
    frame.origin.x = centerX - width / 2;
    if (panel.visible && panel.screen) {
        NSRect available = panel.screen.visibleFrame;
        frame = frameWithinScreen(frame, available);
    }
    [panel setFrame:frame display:YES];
    // The borrowed WebView follows the panel, never the hidden Tauri window.
    originalContent.frame = NSMakeRect(0, 0, width, height);
}
void td_panel_show(void) {
    if (![NSThread isMainThread] || !panel) return;
    if (!panel.visible) {
        NSPoint pointer = NSEvent.mouseLocation;
        NSScreen *screen = NSScreen.mainScreen;
        for (NSScreen *candidate in NSScreen.screens) {
            if (NSPointInRect(pointer, candidate.frame)) { screen = candidate; break; }
        }
        if (panel.userPositioned) {
            // Keep the chosen position on its display; recover if that display
            // was removed or the menu bar / Dock changed the available bounds.
            CGFloat largest = 0;
            for (NSScreen *candidate in NSScreen.screens) {
                NSRect overlap = NSIntersectionRect(panel.frame, candidate.visibleFrame);
                CGFloat area = overlap.size.width * overlap.size.height;
                if (area > largest) { screen = candidate; largest = area; }
            }
            [panel setFrame:frameWithinScreen(panel.frame, screen.visibleFrame) display:YES];
        } else {
            NSRect available = screen.visibleFrame;
            [panel setFrameOrigin:NSMakePoint(NSMidX(available) - panel.frame.size.width / 2,
                                             NSMinY(available) + 36)];
        }
    }
    [panel orderFrontRegardless];
}
void td_panel_hide(void) {
    if ([NSThread isMainThread]) { panel.dragging = NO; [panel orderOut:nil]; }
}
void td_target_clear(uint64_t token) {
    if (![NSThread isMainThread] || (token && token != targetToken)) return;
    if (target) CFRelease(target);
    target = NULL; targetToken = 0; targetPID = 0; targetIsCell = false; targetUnconfirmed = false; targetUnconfirmedSawFocus = false;
    targetTerminal = false;
}
void td_panel_destroy(void) {
    if (![NSThread isMainThread]) return;
    td_paste_access_enabled(false);
    preparedPasteApplications = nil;
    td_target_clear(0);
    td_receipt_clear();
    restoreClipboard();
    [panel orderOut:nil];
    if (originalWindow && originalContent) {
        panel.contentView = [[NSView alloc] initWithFrame:panel.frame];
        originalWindow.contentView = originalContent;
    }
    [panel close]; panel = nil; originalContent = nil; originalWindow = nil;
}
uint32_t td_permissions(bool request) {
    if (![NSThread isMainThread]) return 1;
    NSDictionary *options = @{(__bridge NSString *)kAXTrustedCheckOptionPrompt: @(request)};
    bool ax = AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)options);
    bool post = CGPreflightPostEventAccess();
    if (request && ax && !post) post = CGRequestPostEventAccess();
    bool clipboard = true;
    if (@available(macOS 15.4, *)) {
        NSPasteboard *board = NSPasteboard.generalPasteboard;
        if (request && ax && post && board.accessBehavior != NSPasteboardAccessBehaviorAlwaysAllow) {
            // Explicit Allow access action only. Never trigger this prompt during
            // a recording or delivery, where it could steal the target's focus.
            (void)[board stringForType:NSPasteboardTypeString];
        }
        clipboard = board.accessBehavior == NSPasteboardAccessBehaviorAlwaysAllow;
    }
    return 1 | (ax ? 2 : 0) | (post ? 4 : 0) | (clipboard ? 8 : 0);
}
static id attribute(AXUIElementRef element, CFStringRef name) {
    CFTypeRef value = NULL;
    if (AXUIElementCopyAttributeValue(element, name, &value) != kAXErrorSuccess) return nil;
    return CFBridgingRelease(value);
}
static bool selectedRange(AXUIElementRef element, CFRange *range) {
    CFTypeRef value = NULL;
    if (AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute, &value) != kAXErrorSuccess)
        return false;
    bool valid = CFGetTypeID(value) == AXValueGetTypeID() &&
        AXValueGetType((AXValueRef)value) == kAXValueCFRangeType &&
        AXValueGetValue((AXValueRef)value, kAXValueCFRangeType, range);
    CFRelease(value);
    return valid && range->location >= 0 && range->length >= 0;
}
static bool explicitlyDisabled(AXUIElementRef element) {
    NSNumber *enabled = attribute(element, kAXEnabledAttribute);
    return [enabled isKindOfClass:NSNumber.class] && !enabled.boolValue;
}
static bool textRole(NSString *role) {
    return [@[(__bridge NSString *)kAXTextFieldRole, (__bridge NSString *)kAXTextAreaRole,
              (__bridge NSString *)kAXComboBoxRole] containsObject:role ?: @""];
}
static bool editable(AXUIElementRef element) {
    NSString *role = attribute(element, kAXRoleAttribute);
    NSString *subrole = attribute(element, kAXSubroleAttribute);
    if ([subrole isEqualToString:(__bridge NSString *)kAXSecureTextFieldSubrole]) return false;
    if (!textRole(role)) return false;
    // AXEnabled is optional: TextEdit's document omits it, and so can other
    // editors. Only an explicit false means disabled.
    if (explicitlyDisabled(element)) return false;
    Boolean settable = false;
    return AXUIElementIsAttributeSettable(element, kAXValueAttribute, &settable) == kAXErrorSuccess && settable;
}
static AXUIElementRef focused(pid_t pid) {
    AXUIElementRef app = AXUIElementCreateApplication(pid);
    AXUIElementSetMessagingTimeout(app, 0.15f);
    CFTypeRef result = NULL;
    AXError error = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute, &result);
    CFRelease(app);
    if (error != kAXErrorSuccess || !result) return NULL;
    if (CFGetTypeID(result) != AXUIElementGetTypeID()) { CFRelease(result); return NULL; }
    AXUIElementSetMessagingTimeout((AXUIElementRef)result, 0.15f);
    return (AXUIElementRef)result;
}
// Bounds for the focused-subtree search below. Chromium apps materialize
// their accessibility tree lazily, so the first pass can see a wrapper with
// no children yet; one short retry lets it settle. The budgets keep a hung
// target app from stalling capture: every attribute read already carries a
// 0.15s messaging timeout, and the walk stops at the first usable field.
static const int kResolveMaxDepth = 6;
static const int kResolveMaxNodes = 120;
// Depth-first, tree-order walk for the field the user actually focused. The
// search never leaves the focused element's subtree, so a compose window with
// several fields (To, Subject, Body) can never resolve to one the user was
// not interacting with. Returns a retained reference or NULL.
static AXUIElementRef resolveFieldVisit(AXUIElementRef element, CFRange *selection, int depth, int *budget,
                                       int *childrenSeen) {
    if (!element || depth > kResolveMaxDepth || *budget <= 0) return NULL;
    (*budget)--;
    if (editable(element) && selectedRange(element, selection)) return (AXUIElementRef)CFRetain(element);
    if (depth == kResolveMaxDepth) return NULL;
    id children = attribute(element, kAXChildrenAttribute);
    if (![children isKindOfClass:[NSArray class]]) return NULL;
    (*childrenSeen)++;
    for (id child in (NSArray *)children) {
        if ((__bridge CFTypeRef)child == NULL || CFGetTypeID((__bridge CFTypeRef)child) != AXUIElementGetTypeID())
            continue;
        CFRange found = {0, 0};
        AXUIElementRef match =
            resolveFieldVisit((__bridge AXUIElementRef)child, &found, depth + 1, budget, childrenSeen);
        if (match) { *selection = found; return match; }
        if (*budget <= 0) return NULL;
    }
    return NULL;
}
static AXUIElementRef resolveField(AXUIElementRef root, CFRange *selection, bool patient) {
    int budget = kResolveMaxNodes, childrenSeen = 0;
    AXUIElementRef match = resolveFieldVisit(root, selection, 0, &budget, &childrenSeen);
    // Retry only when the first pass saw no children at all: a populated but
    // fieldless subtree (a toolbar, a Send button's container) is a genuine
    // miss, while a childless wrapper may be a not-yet-materialized tree.
    if (!match && patient && childrenSeen == 0) {
        [NSThread sleepForTimeInterval:0.12];
        budget = kResolveMaxNodes;
        childrenSeen = 0;
        match = resolveFieldVisit(root, selection, 0, &budget, &childrenSeen);
    }
    return match;
}
// Spreadsheet grids expose the selected cell — not a text field — as the
// focused element, and Command-V fills exactly that selection. Accept cells
// only in known spreadsheet hosts so a row selection in any other app can
// never become a paste destination.
static bool spreadsheetCell(AXUIElementRef element, NSString *bundleIdentifier) {
    if (![@[@"com.microsoft.Excel", @"com.apple.iWork.Numbers"] containsObject:bundleIdentifier ?: @""])
        return false;
    NSString *role = attribute(element, kAXRoleAttribute);
    return [role isEqualToString:(__bridge NSString *)kAXCellRole];
}
// Whether Command-V may go to an app whose focused control is not a confirmed
// text field. Apps that draw their own editor (Google Docs, Figma, Zed) report
// a web area, a group, a window or nothing at all, so only those container
// roles pass. Everything else is refused: a password field, a button or menu,
// and also a row, cell, outline, table or list, where Command-V would create
// items instead of inserting text.
static bool unconfirmedRoleAllowed(NSString *role, NSString *subrole) {
    if ([subrole isEqualToString:(__bridge NSString *)kAXSecureTextFieldSubrole]) return false;
    if (!role) return true;
    return [@[@"AXWebArea", (__bridge NSString *)kAXGroupRole, (__bridge NSString *)kAXWindowRole,
              (__bridge NSString *)kAXScrollAreaRole, (__bridge NSString *)kAXSplitGroupRole,
              (__bridge NSString *)kAXLayoutAreaRole, (__bridge NSString *)kAXApplicationRole,
              (__bridge NSString *)kAXUnknownRole] containsObject:role];
}
// A text role that failed the editable checks (no settable value or caret
// range, as in a terminal or a document engine that draws its own text) still
// takes Command-V unless it is a password field or explicitly disabled.
static bool unconfirmedTextAllowed(NSString *role, NSString *subrole, bool disabled) {
    return textRole(role) && ![subrole isEqualToString:(__bridge NSString *)kAXSecureTextFieldSubrole] && !disabled;
}
static bool unconfirmedAllowed(AXUIElementRef element) {
    if (!element) return true;
    NSString *role = attribute(element, kAXRoleAttribute), *subrole = attribute(element, kAXSubroleAttribute);
    return unconfirmedRoleAllowed(role, subrole) ||
        unconfirmedTextAllowed(role, subrole, explicitlyDisabled(element));
}
// At delivery the app may have finished building its tree, so the focus can
// now be the real text field. That is the destination the user meant.
static bool unconfirmedStillAllowed(AXUIElementRef element) {
    return unconfirmedAllowed(element) || editable(element);
}
// Line breaks and tabs become single spaces, so a terminal receives one line.
static NSString *oneLine(NSString *value) {
    static const unichar breaks[] = {'\r', '\n', '\t', '\v', '\f', 0x85, 0x2028, 0x2029};
    NSString *set = [NSString stringWithCharacters:breaks length:sizeof breaks / sizeof *breaks];
    NSArray<NSString *> *parts =
        [value componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:set]];
    NSMutableArray<NSString *> *kept = [NSMutableArray array];
    for (NSString *part in parts) {
        NSString *trimmed = [part stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
        if (trimmed.length) [kept addObject:trimmed];
    }
    return [kept componentsJoinedByString:@" "];
}
// Terminals take the paste like any other app, but as one line: a newline in
// a shell without bracketed paste would run the text as a command.
static bool terminalApplication(NSString *bundleIdentifier) {
    return [@[@"com.apple.Terminal", @"com.googlecode.iterm2", @"dev.warp.Warp-Stable", @"dev.warp.Warp-Preview",
              @"net.kovidgoyal.kitty", @"org.alacritty", @"io.alacritty", @"com.github.wez.wezterm",
              @"com.mitchellh.ghostty", @"co.zeit.hyper", @"org.tabby", @"com.raphaelamorim.rio"]
        containsObject:bundleIdentifier ?: @""];
}
bool td_secure_input(void) {
    if (![NSThread isMainThread]) return false;
    return IsSecureEventInputEnabled();
}
// Why the last capture found no field: AX roles and flags only, never text.
static char captureFailure[192];
static void noteCaptureFailure(AXUIElementRef element, const char *reason) {
    if (!element) { snprintf(captureFailure, sizeof captureFailure, "%s", reason); return; }
    NSString *role = attribute(element, kAXRoleAttribute), *subrole = attribute(element, kAXSubroleAttribute);
    NSNumber *enabled = attribute(element, kAXEnabledAttribute);
    Boolean settable = false;
    AXError settableError = AXUIElementIsAttributeSettable(element, kAXValueAttribute, &settable);
    CFRange range;
    snprintf(captureFailure, sizeof captureFailure, "%s role=%s subrole=%s enabled=%s valueSettable=%s range=%s",
        reason, [role isKindOfClass:NSString.class] ? role.UTF8String : "-",
        [subrole isKindOfClass:NSString.class] ? subrole.UTF8String : "-",
        [enabled isKindOfClass:NSNumber.class] ? (enabled.boolValue ? "yes" : "no") : "missing",
        settableError ? "error" : (settable ? "yes" : "no"), selectedRange(element, &range) ? "yes" : "no");
}
int td_capture_failure(char *output, size_t size) {
    if (![NSThread isMainThread] || !output || !size || !captureFailure[0]) return -1;
    size_t length = strnlen(captureFailure, sizeof captureFailure);
    if (length >= size) return -1;
    memcpy(output, captureFailure, length + 1);
    return (int)length;
}
int td_target_capture(uint64_t token) {
    if (![NSThread isMainThread]) return -1;
    td_target_clear(0);
    captureFailure[0] = '\0';
    if ((td_permissions(false) & 6) != 6) return -1;
    // Secure input is a separate, global state (any password prompt, Touch ID,
    // or sudo session anywhere); attributing it to Accessibility sends users
    // to the wrong Settings pane, so it gets its own code.
    if (IsSecureEventInputEnabled()) return -4;
    NSRunningApplication *front = NSWorkspace.sharedWorkspace.frontmostApplication;
    if (!front || front.processIdentifier == getpid()) {
        noteCaptureFailure(NULL, "no-app");
        return -2;
    }
    // Recover a request skipped before Accessibility permission was granted.
    // This never waits for a field. A destination that exposes none yet is
    // captured as unconfirmed: the app itself, re-checked at delivery.
    preparePasteApplication(front);
    targetTerminal = terminalApplication(front.bundleIdentifier);
    AXUIElementRef element = focused(front.processIdentifier);
    if (!element) {
        targetPID = front.processIdentifier; targetToken = token; targetUnconfirmed = true;
        targetUnconfirmedSawFocus = false;
        return 0;
    }
    CFRange selection = {0, 0};
    AXUIElementRef field = resolveField(element, &selection, true);
    if (field) {
        target = field; targetPID = front.processIdentifier; targetSelection = selection; targetToken = token;
        targetIsCell = false;
        CFRelease(element);
        return 0;
    }
    if (spreadsheetCell(element, front.bundleIdentifier)) {
        target = element; targetPID = front.processIdentifier; targetSelection = selection; targetToken = token;
        targetIsCell = true;
        return 0;
    }
    if (unconfirmedAllowed(element)) {
        targetPID = front.processIdentifier; targetToken = token; targetUnconfirmed = true;
        targetUnconfirmedSawFocus = true;
        CFRelease(element);
        return 0;
    }
    noteCaptureFailure(element, "no-editable-field");
    CFRelease(element);
    return -2;
}
static bool targetStillMatches(uint64_t token) {
    if ((!target && !targetUnconfirmed) || token != targetToken || IsSecureEventInputEnabled() ||
        NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != targetPID) return false;
    AXUIElementRef current = focused(targetPID);
    if (targetUnconfirmed) {
        // Same app still in front. Focus moving onto a button, a menu, a
        // list or a password field since capture withdraws the paste. So does
        // a focus query that fails now although it answered at capture: the
        // focus is then unknown, not absent.
        if (!current) return !targetUnconfirmedSawFocus;
        bool allowed = unconfirmedStillAllowed(current);
        CFRelease(current);
        return allowed;
    }
    if (!current) return false;
    bool same = false;
    if (targetIsCell) {
        NSString *role = attribute(current, kAXRoleAttribute);
        same = CFEqual(current, target) &&
            [role isEqualToString:(__bridge NSString *)kAXCellRole];
    } else {
        CFRange selection = {0, 0};
        AXUIElementRef resolved = resolveField(current, &selection, false);
        same = resolved && CFEqual(resolved, target) && editable(resolved) &&
            selectedRange(resolved, &selection) &&
            selection.location == targetSelection.location && selection.length == targetSelection.length;
        if (resolved) CFRelease(resolved);
    }
    CFRelease(current);
    return same;
}
static NSArray<NSPasteboardItem *> *snapshot(NSPasteboard *board) {
    NSMutableArray *saved = [NSMutableArray array];
    NSUInteger bytes = 0;
    NSArray *items = board.pasteboardItems;
    if (!items && board.types.count) return nil;
    for (NSPasteboardItem *item in items) {
        NSPasteboardItem *copy = [[NSPasteboardItem alloc] init];
        for (NSPasteboardType type in item.types) {
            NSData *data = [item dataForType:type];
            if (!data || data.length > 16 * 1024 * 1024 - bytes) return nil;
            bytes += data.length;
            if (![copy setData:data forType:type]) return nil;
        }
        [saved addObject:copy];
    }
    return saved;
}
// Resolve the Command-V key through the active layout; a hardcoded physical V
// can invoke another command on Dvorak or other non-QWERTY layouts.
static int pasteKeyCode(void) {
    TISInputSourceRef source = TISCopyCurrentKeyboardLayoutInputSource();
    if (!source) return -1;
    CFDataRef data = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData);
    int found = -1;
    if (data && CFGetTypeID(data) == CFDataGetTypeID() && CFDataGetLength(data) > 0) {
        const UCKeyboardLayout *layout = (const UCKeyboardLayout *)CFDataGetBytePtr(data);
        for (UInt16 key = 0; key < 128; ++key) {
            UInt32 dead = 0; UniChar chars[4]; UniCharCount length = 0;
            OSStatus result = UCKeyTranslate(layout, key, kUCKeyActionDown, cmdKey >> 8,
                LMGetKbdType(), kUCKeyTranslateNoDeadKeysMask, &dead, 4, &length, chars);
            if (result == noErr && length == 1 && (chars[0] == 'v' || chars[0] == 'V')) {
                found = key; break;
            }
        }
    }
    CFRelease(source);
    return found;
}
int td_paste(uint64_t token, const char *text) {
    if (![NSThread isMainThread] || (td_permissions(false) & 6) != 6) return -1;
    if (!targetStillMatches(token)) return -2;
    CGEventFlags held = CGEventSourceFlagsState(kCGEventSourceStateCombinedSessionState);
    if (held & (kCGEventFlagMaskCommand | kCGEventFlagMaskControl | kCGEventFlagMaskAlternate |
                kCGEventFlagMaskShift | kCGEventFlagMaskSecondaryFn)) return 1;
    NSString *value = text ? [NSString stringWithUTF8String:text] : nil;
    if (value && targetTerminal) value = oneLine(value);
    if (!value.length) return -1;
    NSPasteboard *board = NSPasteboard.generalPasteboard;
    if (@available(macOS 15.4, *)) {
        if (board.accessBehavior != NSPasteboardAccessBehaviorAlwaysAllow) return -3;
    }
    if (pendingClipboard && board.changeCount == pendingOwnership) return 1;
    pendingClipboard = nil;
    NSInteger before = board.changeCount;
    NSArray *saved = snapshot(board);
    if (!saved || board.changeCount != before || !targetStillMatches(token)) return -3;
    int key = pasteKeyCode();
    if (key < 0) return -1;
    CGEventRef down = CGEventCreateKeyboardEvent(NULL, (CGKeyCode)key, true);
    CGEventRef up = CGEventCreateKeyboardEvent(NULL, (CGKeyCode)key, false);
    if (!down || !up) { if (down) CFRelease(down); if (up) CFRelease(up); return -1; }
    CGEventSetFlags(down, kCGEventFlagMaskCommand);
    // The synthetic key-up must release our Command flag; otherwise subsequent
    // dispatches can mistake it for a still-held physical modifier.
    CGEventSetFlags(up, 0);
    NSInteger cleared = [board clearContents];
    if (![board setString:value forType:NSPasteboardTypeString]) {
        restoreSnapshot(board, cleared, saved);
        CFRelease(down); CFRelease(up); return -3;
    }
    NSInteger owned = board.changeCount;
    pendingClipboard = saved; pendingOwnership = owned;
    if (receiptsEnabled && !targetIsCell && target) {
        if (receipt) CFRelease(receipt);
        receipt = (AXUIElementRef)CFRetain(target); receiptPID = targetPID;
        receiptLocation = targetSelection.location; receiptLength = (CFIndex)value.length;
        receiptToken = token;
        receiptStartWatching();
    }
    // Consume before posting: another call can never duplicate this dispatch.
    td_target_clear(token);
    CGEventPost(kCGHIDEventTap, down); CGEventPost(kCGHIDEventTap, up);
    CFRelease(down); CFRelease(up);
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        // changeCount indicates ownership, not paste consumption. This delay is
        // best effort; never overwrite text copied by the user or another app.
        if (pendingClipboard && pendingOwnership == owned) restoreClipboard();
    });
    return 0;
}
// Text of `element` in [location, location + length), clamped to the field.
// Uses the parameterized range read; falls back to a bounded AXValue slice.
static NSString *rangeText(AXUIElementRef element, CFIndex location, CFIndex length) {
    if (location < 0 || length < 0) return nil;
    // An empty range (an empty field, or the caret at its start) is readable text.
    if (length == 0) return @"";
    NSNumber *count = attribute(element, kAXNumberOfCharactersAttribute);
    if ([count isKindOfClass:NSNumber.class]) {
        CFIndex total = count.longValue;
        if (location > total) return nil;
        length = MIN(length, total - location);
        if (length <= 0) return @"";
        CFRange range = CFRangeMake(location, length);
        AXValueRef parameter = AXValueCreate(kAXValueCFRangeType, &range);
        CFTypeRef value = NULL;
        AXError error = AXUIElementCopyParameterizedAttributeValue(element,
            kAXStringForRangeParameterizedAttribute, parameter, &value);
        CFRelease(parameter);
        if (error == kAXErrorSuccess && value && CFGetTypeID(value) == CFStringGetTypeID())
            return CFBridgingRelease(value);
        if (value) CFRelease(value);
    }
    NSString *whole = attribute(element, kAXValueAttribute);
    if (![whole isKindOfClass:NSString.class] || whole.length > 200000 || location > (CFIndex)whole.length)
        return nil;
    return [whole substringWithRange:NSMakeRange(location, MIN(length, (CFIndex)whole.length - location))];
}
static bool secureElement(AXUIElementRef element) {
    NSString *subrole = attribute(element, kAXSubroleAttribute);
    return [subrole isEqualToString:(__bridge NSString *)kAXSecureTextFieldSubrole] || IsSecureEventInputEnabled();
}
// The watch ends on its own after this long; Rust's read-back normally ends it first.
static const CFAbsoluteTime receiptWatchSeconds = 120;
static const NSTimeInterval receiptPollSeconds = 0.3;
enum { receiptFromSnapshot = 1, receiptNotifiedFlag = 2, receiptPolledFlag = 4 };

static NSString *receiptSpan(void) {
    if (!receipt) return nil;
    AXUIElementSetMessagingTimeout(receipt, 0.15f);
    NSString *text = rangeText(receipt, receiptLocation, MIN(receiptLength * 2 + 80, (CFIndex)32768));
    if (text) return text;
    // A field now shorter than where the paste began has lost the pasted text:
    // that is an empty span (sent), not an unreadable field.
    NSNumber *count = attribute(receipt, kAXNumberOfCharactersAttribute);
    return [count isKindOfClass:NSNumber.class] && count.longValue <= receiptLocation ? @"" : nil;
}
static bool blankText(NSString *text) {
    return [text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length == 0;
}
static void receiptStopWatching(void) {
    if (receiptObserver) {
        if (receipt) {
            AXObserverRemoveNotification(receiptObserver, receipt, kAXValueChangedNotification);
            AXObserverRemoveNotification(receiptObserver, receipt, kAXUIElementDestroyedNotification);
        }
        CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(receiptObserver),
                              kCFRunLoopCommonModes);
        CFRelease(receiptObserver);
        receiptObserver = NULL;
    }
    [receiptPoll invalidate];
    receiptPoll = nil;
}
// The field was emptied (sent) or went away: stop watching and ask Rust to
// read the receipt now. The snapshot stays until that read or a clear.
static void receiptFinish(void) {
    if (!receipt || receiptFinished) return;
    receiptFinished = true;
    receiptStopWatching();
    if (receiptFinishedHandler) receiptFinishedHandler(receiptToken);
}
// Read the span once and keep it while it still holds text.
static void receiptObserve(bool polled) {
    if (!receipt || receiptFinished) return;
    if (secureElement(receipt) ||
        CFAbsoluteTimeGetCurrent() - receiptWatchStarted > receiptWatchSeconds) {
        receiptStopWatching();
        return;
    }
    CFAbsoluteTime began = CFAbsoluteTimeGetCurrent();
    NSString *text = receiptSpan();
    // A slow or hung app must not stall the main thread every tick.
    if (polled && CFAbsoluteTimeGetCurrent() - began > 0.1) {
        [receiptPoll invalidate];
        receiptPoll = nil;
    }
    if (!text) return;
    if (blankText(text)) {
        receiptFinish();
        return;
    }
    if (polled && receiptSnapshot && ![receiptSnapshot isEqualToString:text]) receiptPolled = true;
    receiptSnapshot = text;
}
static void receiptChanged(AXObserverRef observer, AXUIElementRef element, CFStringRef notification,
                           void *context) {
    (void)observer; (void)element; (void)context;
    if (!receipt || receiptFinished) return;
    if (CFEqual(notification, kAXUIElementDestroyedNotification)) {
        receiptFinish();
        return;
    }
    receiptNotified = true;
    receiptObserve(false);
}
// Notifications first; polling covers apps that never send them, only while
// that app is frontmost and until the first notification arrives.
static void receiptStartWatching(void) {
    receiptStopWatching();
    receiptSnapshot = nil;
    receiptNotified = false;
    receiptPolled = false;
    receiptFinished = false;
    receiptWatchStarted = CFAbsoluteTimeGetCurrent();
    AXObserverRef observer = NULL;
    if (AXObserverCreate(receiptPID, receiptChanged, &observer) == kAXErrorSuccess && observer) {
        AXObserverAddNotification(observer, receipt, kAXValueChangedNotification, NULL);
        AXObserverAddNotification(observer, receipt, kAXUIElementDestroyedNotification, NULL);
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), kCFRunLoopCommonModes);
        receiptObserver = observer;
    }
    receiptPoll = [NSTimer timerWithTimeInterval:receiptPollSeconds repeats:YES block:^(NSTimer *timer) {
        (void)timer;
        if (receiptNotified) {
            [receiptPoll invalidate];
            receiptPoll = nil;
            return;
        }
        if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != receiptPID) return;
        receiptObserve(true);
    }];
    [NSRunLoop.mainRunLoop addTimer:receiptPoll forMode:NSRunLoopCommonModes];
}
static int copyOut(NSString *text, char *output, size_t size) {
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
    if (!data || data.length >= size) return -1;
    memcpy(output, data.bytes, data.length);
    output[data.length] = '\0';
    return (int)data.length;
}
// Up to `limit` UTF-16 units of the captured field before its caret (opt-in
// field words). Returns bytes written, or -1 when nothing may be read.
int td_target_context(uint64_t token, size_t limit, char *output, size_t size) {
    if (![NSThread isMainThread] || !output || !size || !target || token != targetToken || targetIsCell ||
        secureElement(target)) return -1;
    CFIndex start = MAX(0, targetSelection.location - (CFIndex)limit);
    NSString *text = rangeText(target, start, targetSelection.location - start);
    return text ? copyOut(text, output, size) : -1;
}
void td_paste_receipts_enabled(bool enabled) {
    if (![NSThread isMainThread]) return;
    receiptsEnabled = enabled;
    if (!enabled) td_receipt_clear();
}
void td_receipt_clear(void) {
    if (![NSThread isMainThread]) return;
    receiptStopWatching();
    receiptSnapshot = nil;
    receiptNotified = false; receiptPolled = false; receiptFinished = false;
    if (receipt) CFRelease(receipt);
    receipt = NULL; receiptPID = 0; receiptLocation = 0; receiptLength = 0; receiptToken = 0;
}
// Called on the main thread with the paste token when a watched field empties.
void td_receipt_set_finished(void (*handler)(uint64_t)) {
    if (![NSThread isMainThread]) return;
    receiptFinishedHandler = handler;
}
// Read-back of the last paste: the text from where it began, up to twice its
// length plus a margin. When the field is now empty or gone, the last text the
// watch saw there instead (`receiptFromSnapshot` in `flags`). `token` names the
// paste (0 takes any). Returns bytes written; -1 when nothing could be read.
int td_receipt_read(uint64_t token, uint64_t *pasted, uint32_t *flags, char *output, size_t size) {
    if (![NSThread isMainThread] || !receipt || !output || !size || (token && token != receiptToken)) return -1;
    NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:receiptPID];
    NSString *text = nil;
    if (app && !app.terminated && !secureElement(receipt)) text = receiptSpan();
    uint32_t found = (receiptNotified ? receiptNotifiedFlag : 0) | (receiptPolled ? receiptPolledFlag : 0);
    // Use the watch's last text only when the pasted text is gone: the span is
    // empty now, or the watch already saw it empty or the field go away. A field
    // that is merely unreadable now stays unreadable.
    if (((text && blankText(text)) || (!text && receiptFinished)) && receiptSnapshot) {
        text = receiptSnapshot;
        found |= receiptFromSnapshot;
    }
    int written = text ? copyOut(text, output, size) : -1;
    if (pasted) *pasted = receiptToken;
    if (flags) *flags = found;
    td_receipt_clear();
    return written;
}
bool td_copy(const char *text) {
    if (![NSThread isMainThread] || !text) return false;
    NSString *value = [NSString stringWithUTF8String:text];
    if (!value) return false;
    [NSPasteboard.generalPasteboard clearContents];
    return [NSPasteboard.generalPasteboard setString:value forType:NSPasteboardTypeString];
}

// First-run setup (issue #270). Microphone: 0 not asked, 1 restricted,
// 2 denied, 3 allowed, 4 just asked (the system prompt is showing). Asking is
// explicit only; a read never prompts.
int32_t td_microphone(bool request) {
    AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    switch (status) {
        case AVAuthorizationStatusAuthorized: return 3;
        case AVAuthorizationStatusDenied: return 2;
        case AVAuthorizationStatusRestricted: return 1;
        case AVAuthorizationStatusNotDetermined:
        default:
            if (!request) return 0;
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) { (void)granted; }];
            return 4;
    }
}
// The chip name (for example "Apple M3") and physical memory in bytes.
uint64_t td_device(char *chip, size_t capacity) {
    if (chip && capacity) {
        size_t size = capacity;
        if (sysctlbyname("machdep.cpu.brand_string", chip, &size, NULL, 0) != 0) chip[0] = 0;
        chip[capacity - 1] = 0;
    }
    return NSProcessInfo.processInfo.physicalMemory;
}
// Space available for new files on the volume holding `path`, counting
// purgeable space macOS frees on demand; -1 when unknown.
int64_t td_free_space(const char *path) {
    if (!path) return -1;
    NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
    while (url && ![url checkResourceIsReachableAndReturnError:nil]) {
        NSURL *parent = url.URLByDeletingLastPathComponent;
        if ([parent isEqual:url]) break;
        url = parent;
    }
    NSNumber *free = nil;
    if (![url getResourceValue:&free forKey:NSURLVolumeAvailableCapacityForImportantUsageKey error:nil] || !free)
        return -1;
    return free.longLongValue;
}
