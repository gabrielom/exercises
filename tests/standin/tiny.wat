;; The source of tiny.wasm, 38 bytes: the smallest module the stand-in can
;; load, compile and call, so that the tests see a WebAssembly file take the
;; same way through the shell as the real app's two.
(module
  (func (export "seven") (result i32)
    i32.const 7))
