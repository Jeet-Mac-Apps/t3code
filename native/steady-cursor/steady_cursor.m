// Chromium calls -[NSCursor set] on every mouse move. With a pointer colour or size chosen in
// Accessibility, macOS redraws the pointer from its PDF each time, about 4 ms of main thread.
// Setting the same cursor again within 100 ms is skipped; a change always goes through, and the
// 100 ms bound restores the cursor if another app replaced it.
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/runtime.h>

static const CFTimeInterval kRepeatWindow = 0.1;
static void (*originalSet)(NSCursor *, SEL);

static void steadySet(NSCursor *self, SEL command) {
  static NSCursor *last;
  static CFTimeInterval lastAt;
  if (!NSThread.isMainThread) {
    originalSet(self, command);
    return;
  }
  CFTimeInterval now = CACurrentMediaTime();
  if (self == last && now - lastAt < kRepeatWindow) return;
  last = self;
  lastAt = now;
  originalSet(self, command);
}

// A Node-API module with no exports: loading it is all it takes.
__attribute__((visibility("default"))) int32_t node_api_module_get_api_version_v1(void) {
  return 8;
}

__attribute__((visibility("default"))) void *napi_register_module_v1(void *env, void *exports) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    Method set = class_getInstanceMethod(NSCursor.class, @selector(set));
    if (set) originalSet = (void (*)(NSCursor *, SEL))method_setImplementation(set, (IMP)steadySet);
  });
  return exports;
}
