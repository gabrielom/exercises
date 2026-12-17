(module
  (tag $t)
  (func (export "f") (result i32)
    (try (result i32)
      (do (throw $t))
      (catch $t (i32.const 7)))))
