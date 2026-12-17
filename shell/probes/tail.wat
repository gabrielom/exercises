(module
  (import "env" "tail" (func $tail (param i32) (result i32)))
  (import "env" "plain" (func $plain (param i32) (result i32)))
  (func (export "bits") (param f32) (result i32)
    (i32.reinterpret_f32 (local.get 0)))
  (func (export "viaTail") (param i32) (result i32)
    (call $tail (local.get 0)))
  (func (export "viaPlain") (param i32) (result i32)
    (call $plain (local.get 0))))
