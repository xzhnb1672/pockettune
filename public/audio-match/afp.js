"use strict";
const WASM_BINARY_PLACEHOLDER = "WASM_BINARY_PLACEHOLDER";
if (typeof globalThis.setInterval != "function") {
  globalThis.setInterval = function pm$$setInterval(fn, timeout) {
    const timerHnd = { cancel: false };
    function fnWrapper() {
      if (timerHnd.cancel)
        return;
      setTimeout(fnWrapper, timeout);
      fn();
    }
    timerHnd.id = setTimeout(fnWrapper, timeout);
    return timerHnd;
  };
  globalThis.clearInterval = function pm$$clearInterval(timerHnd) {
    timerHnd.clear = true;
    clearTimeout(timerHnd.id);
  };
}
globalThis.b64decode = function b64decode(data) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
};
globalThis.b64encode = function b64encode(data) {
  return btoa(String.fromCharCode(...data));
};
let AudioFingerprintRuntime = (() => {
  var n, o = void 0 !== o ? o : {}, i = {};
  for (n in o)
    o.hasOwnProperty(n) && (i[n] = o[n]);
  var read_, readSync, readBinary, c, f, l = [], p = "./this.program", readSync = function(t2, e2, r) {
    switch (t2) {
      case WASM_BINARY_PLACEHOLDER:
        if (typeof WASM_BINARY == "undefined") {
          const { WASM_BINARY: WASM_BINARY2 } = require("./afp.wasm.js");
          e2(globalThis.b64decode(WASM_BINARY2));
        } else {
          e2(globalThis.b64decode(WASM_BINARY));
        }
      default:
        throw "Reading " + t2 + " is not supported";
        break;
    }
  };
  var v = o.print || console.log.bind(console), g = o.printErr || console.warn.bind(console);
  for (n in i)
    i.hasOwnProperty(n) && (o[n] = i[n]);
  i = null, o.arguments && (l = o.arguments), o.thisProgram && (p = o.thisProgram), o.quit && o.quit;
  var w;
  o.wasmBinary && (w = o.wasmBinary);
  var b, _ = o.noExitRuntime || true;
  "object" != typeof WebAssembly && abort("no native wasm support detected");
  var C = false;
  function T(t2, e2) {
    t2 || abort("Assertion failed: " + e2);
  }
  var UTF8Decoder = "undefined" != typeof TextDecoder ? new TextDecoder("utf8") : void 0;
  function UTF8ArrayToString(heap, idx, maxBytesToRead) {
    var endIdx = idx + maxBytesToRead;
    var endPtr = idx;
    while (heap[endPtr] && !(endPtr >= endIdx)) ++endPtr;
    if (endPtr - idx > 16 && heap.subarray && UTF8Decoder) {
      return UTF8Decoder.decode(heap.subarray(idx, endPtr));
    } else {
      var str = "";
      while (idx < endPtr) {
        var u0 = heap[idx++];
        if (!(u0 & 128)) {
          str += String.fromCharCode(u0);
          continue;
        }
        var u1 = heap[idx++] & 63;
        if ((u0 & 224) == 192) {
          str += String.fromCharCode((u0 & 31) << 6 | u1);
          continue;
        }
        var u2 = heap[idx++] & 63;
        if ((u0 & 240) == 224) {
          u0 = (u0 & 15) << 12 | u1 << 6 | u2;
        } else {
          u0 = (u0 & 7) << 18 | u1 << 12 | u2 << 6 | heap[idx++] & 63;
        }
        if (u0 < 65536) {
          str += String.fromCharCode(u0);
        } else {
          var ch = u0 - 65536;
          str += String.fromCharCode(55296 | ch >> 10, 56320 | ch & 1023);
        }
      }
    }
    return str;
  }
  function UTF8ToString(ptr, maxBytesToRead) {
    return ptr ? UTF8ArrayToString(HEAPU8, ptr, maxBytesToRead) : "";
  }
  function UTF8ToString(t2, e2) {
    return t2 ? UTF8ArrayToString(O, t2, e2) : "";
  }
  function stringToUTF8Array(str, heap, outIdx, maxBytesToWrite) {
    if (!(maxBytesToWrite > 0)) return 0;
    var startIdx = outIdx;
    var endIdx = outIdx + maxBytesToWrite - 1;
    for (var i2 = 0; i2 < str.length; ++i2) {
      var u = str.charCodeAt(i2);
      if (u >= 55296 && u <= 57343) {
        var u1 = str.charCodeAt(++i2);
        u = 65536 + ((u & 1023) << 10) | u1 & 1023;
      }
      if (u <= 127) {
        if (outIdx >= endIdx) break;
        heap[outIdx++] = u;
      } else if (u <= 2047) {
        if (outIdx + 1 >= endIdx) break;
        heap[outIdx++] = 192 | u >> 6;
        heap[outIdx++] = 128 | u & 63;
      } else if (u <= 65535) {
        if (outIdx + 2 >= endIdx) break;
        heap[outIdx++] = 224 | u >> 12;
        heap[outIdx++] = 128 | u >> 6 & 63;
        heap[outIdx++] = 128 | u & 63;
      } else {
        if (outIdx + 3 >= endIdx) break;
        heap[outIdx++] = 240 | u >> 18;
        heap[outIdx++] = 128 | u >> 12 & 63;
        heap[outIdx++] = 128 | u >> 6 & 63;
        heap[outIdx++] = 128 | u & 63;
      }
    }
    heap[outIdx] = 0;
    return outIdx - startIdx;
  }
  function UTF8CharCount(t2) {
    for (var e2 = 0, r = 0; r < t2.length; ++r) {
      var n2 = t2.charCodeAt(r);
      n2 >= 55296 && n2 <= 57343 && (n2 = 65536 + ((1023 & n2) << 10) | 1023 & t2.charCodeAt(++r)), n2 <= 127 ? ++e2 : e2 += n2 <= 2047 ? 2 : n2 <= 65535 ? 3 : 4;
    }
    return e2;
  }
  var E, S, O, k, W, j, R, M, I, UTF16Decoder = "undefined" != typeof TextDecoder ? new TextDecoder("utf-16le") : void 0;
  function UTF16ArrayToString(t2, e2) {
    for (var r = t2, n2 = r >> 1, o2 = n2 + e2 / 2; !(n2 >= o2) && W[n2]; )
      ++n2;
    if ((r = n2 << 1) - t2 > 32 && UTF16Decoder)
      return UTF16Decoder.decode(O.subarray(t2, r));
    for (var i2 = "", a = 0; !(a >= e2 / 2); ++a) {
      var u = k[t2 + 2 * a >> 1];
      if (0 == u)
        break;
      i2 += String.fromCharCode(u);
    }
    return i2;
  }
  function H(t2, e2, r) {
    if (void 0 === r && (r = 2147483647), r < 2)
      return 0;
    for (var n2 = e2, o2 = (r -= 2) < 2 * t2.length ? r / 2 : t2.length, i2 = 0; i2 < o2; ++i2) {
      var a = t2.charCodeAt(i2);
      k[e2 >> 1] = a, e2 += 2;
    }
    return k[e2 >> 1] = 0, e2 - n2;
  }
  function Y(t2) {
    return 2 * t2.length;
  }
  function V(t2, e2) {
    for (var r = 0, n2 = ""; !(r >= e2 / 4); ) {
      var o2 = j[t2 + 4 * r >> 2];
      if (0 == o2)
        break;
      if (++r, o2 >= 65536) {
        var i2 = o2 - 65536;
        n2 += String.fromCharCode(55296 | i2 >> 10, 56320 | 1023 & i2);
      } else
        n2 += String.fromCharCode(o2);
    }
    return n2;
  }
  function z(t2, e2, r) {
    if (void 0 === r && (r = 2147483647), r < 4)
      return 0;
    for (var n2 = e2, o2 = n2 + r - 4, i2 = 0; i2 < t2.length; ++i2) {
      var a = t2.charCodeAt(i2);
      if (a >= 55296 && a <= 57343)
        a = 65536 + ((1023 & a) << 10) | 1023 & t2.charCodeAt(++i2);
      if (j[e2 >> 2] = a, (e2 += 4) + 4 > o2)
        break;
    }
    return j[e2 >> 2] = 0, e2 - n2;
  }
  function B(t2) {
    for (var e2 = 0, r = 0; r < t2.length; ++r) {
      var n2 = t2.charCodeAt(r);
      n2 >= 55296 && n2 <= 57343 && ++r, e2 += 4;
    }
    return e2;
  }
  o.INITIAL_MEMORY;
  var L, G = [], N = [], q = [];
  var J = 0, X = null, Z = null;
  function abort(what) {
    throw o.onAbort && o.onAbort(what), g(what = "Aborted(" + what + ")"), C = true, 1, what += ". Build with -s ASSERTIONS=1 for more info.", new WebAssembly.RuntimeError(what);
  }
  o.preloadedImages = {}, o.preloadedAudios = {};
  var Q;
  function isDataURI(t2) {
    return t2.startsWith("data:application/octet-stream;base64,");
  }
  function isFileURI(t2) {
    return t2.startsWith("file://");
  }
  function getBinary(file) {
    try {
      if (file == Q && w)
        return new Uint8Array(w);
      if (readBinary)
        return readBinary(file);
      throw "both async and sync fetching of the wasm failed";
    } catch (t2) {
      abort(t2);
    }
  }
  function callRuntimeCallbacks(cb) {
    for (; cb.length > 0; ) {
      var func = cb.shift();
      if ("function" != typeof func) {
        var r = func.func;
        "number" == typeof r ? void 0 === func.arg ? it(r)() : it(r)(func.arg) : r(void 0 === func.arg ? null : func.arg);
      } else
        func(o);
    }
  }
  var wasmBinaryFile = WASM_BINARY_PLACEHOLDER;
  isDataURI(wasmBinaryFile) || (Q = /* @__PURE__ */ (function(t2) {
    return wasmBinaryFile;
  })(Q));
  var ot = [];
  function it(t2) {
    var e2 = ot[t2];
    return e2 || (t2 >= ot.length && (ot.length = t2 + 1), ot[t2] = e2 = L.get(t2)), e2;
  }
  function ExceptionInfo(excPtr) {
    this.excPtr = excPtr, this.ptr = excPtr - 16, this.set_type = function(t2) {
      j[this.ptr + 4 >> 2] = t2;
    }, this.get_type = function() {
      return j[this.ptr + 4 >> 2];
    }, this.set_destructor = function(t2) {
      j[this.ptr + 8 >> 2] = t2;
    }, this.get_destructor = function() {
      return j[this.ptr + 8 >> 2];
    }, this.set_refcount = function(t2) {
      j[this.ptr >> 2] = t2;
    }, this.set_caught = function(t2) {
      t2 = t2 ? 1 : 0, S[this.ptr + 12 >> 0] = t2;
    }, this.get_caught = function() {
      return 0 != S[this.ptr + 12 >> 0];
    }, this.set_rethrown = function(t2) {
      t2 = t2 ? 1 : 0, S[this.ptr + 13 >> 0] = t2;
    }, this.get_rethrown = function() {
      return 0 != S[this.ptr + 13 >> 0];
    }, this.init = function(t2, e2) {
      this.set_type(t2), this.set_destructor(e2), this.set_refcount(0), this.set_caught(false), this.set_rethrown(false);
    }, this.add_ref = function() {
      var t2 = j[this.ptr >> 2];
      j[this.ptr >> 2] = t2 + 1;
    }, this.release_ref = function() {
      var t2 = j[this.ptr >> 2];
      return j[this.ptr >> 2] = t2 - 1, 1 === t2;
    };
  }
  function ut(t2) {
    switch (t2) {
      case 1:
        return 0;
      case 2:
        return 1;
      case 4:
        return 2;
      case 8:
        return 3;
      default:
        throw new TypeError("Unknown type size: " + t2);
    }
  }
  var st = void 0;
  function ct(t2) {
    for (var e2 = "", r = t2; O[r]; )
      e2 += st[O[r++]];
    return e2;
  }
  var ft = {}, lt = {}, pt = {};
  function dt(t2) {
    if (void 0 === t2)
      return "_unknown";
    var e2 = (t2 = t2.replace(/[^a-zA-Z0-9_]/g, "$")).charCodeAt(0);
    return e2 >= 48 && e2 <= 57 ? "_" + t2 : t2;
  }
  function ht(t2, e2) {
    return t2 = dt(t2), new Function("body", "return function " + t2 + '() {\n    "use strict";    return body.apply(this, arguments);\n};\n')(e2);
  }
  function yt(t2, e2) {
    var r = ht(e2, (function(t3) {
      this.name = e2, this.message = t3;
      var r2 = new Error(t3).stack;
      void 0 !== r2 && (this.stack = this.toString() + "\n" + r2.replace(/^Error(:[^\n]*)?\n/, ""));
    }));
    return r.prototype = Object.create(t2.prototype), r.prototype.constructor = r, r.prototype.toString = function() {
      return void 0 === this.message ? this.name : this.name + ": " + this.message;
    }, r;
  }
  var mt = void 0;
  function vt(t2) {
    throw new mt(t2);
  }
  var gt = void 0;
  function wt(t2) {
    throw new gt(t2);
  }
  function bt(t2, e2, r) {
    function n2(e3) {
      var n3 = r(e3);
      n3.length !== t2.length && wt("Mismatched type converter count");
      for (var o3 = 0; o3 < t2.length; ++o3)
        _t(t2[o3], n3[o3]);
    }
    t2.forEach((function(t3) {
      pt[t3] = e2;
    }));
    var o2 = new Array(e2.length), i2 = [], a = 0;
    e2.forEach((function(t3, e3) {
      lt.hasOwnProperty(t3) ? o2[e3] = lt[t3] : (i2.push(t3), ft.hasOwnProperty(t3) || (ft[t3] = []), ft[t3].push((function() {
        o2[e3] = lt[t3], ++a === i2.length && n2(o2);
      })));
    })), 0 === i2.length && n2(o2);
  }
  function _t(t2, e2, r) {
    if (r = r || {}, !("argPackAdvance" in e2))
      throw new TypeError("registerType registeredInstance requires argPackAdvance");
    var n2 = e2.name;
    if (t2 || vt('type "' + n2 + '" must have a positive integer typeid pointer'), lt.hasOwnProperty(t2)) {
      if (r.ignoreDuplicateRegistrations)
        return;
      vt("Cannot register type '" + n2 + "' twice");
    }
    if (lt[t2] = e2, delete pt[t2], ft.hasOwnProperty(t2)) {
      var o2 = ft[t2];
      delete ft[t2], o2.forEach((function(t3) {
        t3();
      }));
    }
  }
  function Ct(t2) {
    if (!(this instanceof Rt))
      return false;
    if (!(t2 instanceof Rt))
      return false;
    for (var e2 = this.$$.ptrType.registeredClass, r = this.$$.ptr, n2 = t2.$$.ptrType.registeredClass, o2 = t2.$$.ptr; e2.baseClass; )
      r = e2.upcast(r), e2 = e2.baseClass;
    for (; n2.baseClass; )
      o2 = n2.upcast(o2), n2 = n2.baseClass;
    return e2 === n2 && r === o2;
  }
  function Tt(t2) {
    vt(t2.$$.ptrType.registeredClass.name + " instance already deleted");
  }
  var $t = false;
  function Pt(t2) {
  }
  function At(t2) {
    t2.count.value -= 1, 0 === t2.count.value && (function(t3) {
      t3.smartPtr ? t3.smartPtrType.rawDestructor(t3.smartPtr) : t3.ptrType.registeredClass.rawDestructor(t3.ptr);
    })(t2);
  }
  function Dt(t2) {
    return "undefined" == typeof FinalizationRegistry ? (Dt = function(t3) {
      return t3;
    }, t2) : ($t = new FinalizationRegistry((function(t3) {
      At(t3.$$);
    })), Dt = function(t3) {
      var e2 = {
        $$: t3.$$
      };
      return $t.register(t3, e2, t3), t3;
    }, Pt = function(t3) {
      $t.unregister(t3);
    }, Dt(t2));
  }
  function Ft() {
    if (this.$$.ptr || Tt(this), this.$$.preservePointerOnDelete)
      return this.$$.count.value += 1, this;
    var t2, e2 = Dt(Object.create(Object.getPrototypeOf(this), {
      $$: {
        value: (t2 = this.$$, {
          count: t2.count,
          deleteScheduled: t2.deleteScheduled,
          preservePointerOnDelete: t2.preservePointerOnDelete,
          ptr: t2.ptr,
          ptrType: t2.ptrType,
          smartPtr: t2.smartPtr,
          smartPtrType: t2.smartPtrType
        })
      }
    }));
    return e2.$$.count.value += 1, e2.$$.deleteScheduled = false, e2;
  }
  function Et() {
    this.$$.ptr || Tt(this), this.$$.deleteScheduled && !this.$$.preservePointerOnDelete && vt("Object already scheduled for deletion"), Pt(this), At(this.$$), this.$$.preservePointerOnDelete || (this.$$.smartPtr = void 0, this.$$.ptr = void 0);
  }
  function St() {
    return !this.$$.ptr;
  }
  var Ot = void 0, kt = [];
  function Wt() {
    for (; kt.length; ) {
      var t2 = kt.pop();
      t2.$$.deleteScheduled = false, t2.delete();
    }
  }
  function jt() {
    return this.$$.ptr || Tt(this), this.$$.deleteScheduled && !this.$$.preservePointerOnDelete && vt("Object already scheduled for deletion"), kt.push(this), 1 === kt.length && Ot && Ot(Wt), this.$$.deleteScheduled = true, this;
  }
  function Rt() {
  }
  var Mt = {};
  function It(t2, e2, r) {
    if (void 0 === t2[e2].overloadTable) {
      var n2 = t2[e2];
      t2[e2] = function() {
        return t2[e2].overloadTable.hasOwnProperty(arguments.length) || vt("Function '" + r + "' called with an invalid number of arguments (" + arguments.length + ") - expects one of (" + t2[e2].overloadTable + ")!"), t2[e2].overloadTable[arguments.length].apply(this, arguments);
      }, t2[e2].overloadTable = [], t2[e2].overloadTable[n2.argCount] = n2;
    }
  }
  function xt(t2, e2, r) {
    o.hasOwnProperty(t2) ? ((void 0 === r || void 0 !== o[t2].overloadTable && void 0 !== o[t2].overloadTable[r]) && vt("Cannot register public name '" + t2 + "' twice"), It(o, t2, t2), o.hasOwnProperty(r) && vt("Cannot register multiple overloads of a function with the same number of arguments (" + r + ")!"), o[t2].overloadTable[r] = e2) : (o[t2] = e2, void 0 !== r && (o[t2].numArguments = r));
  }
  function Ut(t2, e2, r, n2, o2, i2, a, u) {
    this.name = t2, this.constructor = e2, this.instancePrototype = r, this.rawDestructor = n2, this.baseClass = o2, this.getActualType = i2, this.upcast = a, this.downcast = u, this.pureVirtualFunctions = [];
  }
  function Ht(t2, e2, r) {
    for (; e2 !== r; )
      e2.upcast || vt("Expected null or instance of " + r.name + ", got an instance of " + e2.name), t2 = e2.upcast(t2), e2 = e2.baseClass;
    return t2;
  }
  function Yt(t2, e2) {
    if (null === e2)
      return this.isReference && vt("null is not a valid " + this.name), 0;
    e2.$$ || vt('Cannot pass "' + ge(e2) + '" as a ' + this.name), e2.$$.ptr || vt("Cannot pass deleted object as a pointer of type " + this.name);
    var r = e2.$$.ptrType.registeredClass;
    return Ht(e2.$$.ptr, r, this.registeredClass);
  }
  function Vt(t2, e2) {
    var r;
    if (null === e2)
      return this.isReference && vt("null is not a valid " + this.name), this.isSmartPointer ? (r = this.rawConstructor(), null !== t2 && t2.push(this.rawDestructor, r), r) : 0;
    e2.$$ || vt('Cannot pass "' + ge(e2) + '" as a ' + this.name), e2.$$.ptr || vt("Cannot pass deleted object as a pointer of type " + this.name), !this.isConst && e2.$$.ptrType.isConst && vt("Cannot convert argument of type " + (e2.$$.smartPtrType ? e2.$$.smartPtrType.name : e2.$$.ptrType.name) + " to parameter type " + this.name);
    var n2 = e2.$$.ptrType.registeredClass;
    if (r = Ht(e2.$$.ptr, n2, this.registeredClass), this.isSmartPointer)
      switch (void 0 === e2.$$.smartPtr && vt("Passing raw pointer to smart pointer is illegal"), this.sharingPolicy) {
        case 0:
          e2.$$.smartPtrType === this ? r = e2.$$.smartPtr : vt("Cannot convert argument of type " + (e2.$$.smartPtrType ? e2.$$.smartPtrType.name : e2.$$.ptrType.name) + " to parameter type " + this.name);
          break;
        case 1:
          r = e2.$$.smartPtr;
          break;
        case 2:
          if (e2.$$.smartPtrType === this)
            r = e2.$$.smartPtr;
          else {
            var o2 = e2.clone();
            r = this.rawShare(r, ve.toHandle((function() {
              o2.delete();
            }))), null !== t2 && t2.push(this.rawDestructor, r);
          }
          break;
        default:
          vt("Unsupporting sharing policy");
      }
    return r;
  }
  function zt(t2, e2) {
    if (null === e2)
      return this.isReference && vt("null is not a valid " + this.name), 0;
    e2.$$ || vt('Cannot pass "' + ge(e2) + '" as a ' + this.name), e2.$$.ptr || vt("Cannot pass deleted object as a pointer of type " + this.name), e2.$$.ptrType.isConst && vt("Cannot convert argument of type " + e2.$$.ptrType.name + " to parameter type " + this.name);
    var r = e2.$$.ptrType.registeredClass;
    return Ht(e2.$$.ptr, r, this.registeredClass);
  }
  function Bt(t2) {
    return this.fromWireType(R[t2 >> 2]);
  }
  function Lt(t2) {
    return this.rawGetPointee && (t2 = this.rawGetPointee(t2)), t2;
  }
  function Gt(t2) {
    this.rawDestructor && this.rawDestructor(t2);
  }
  function Nt(t2) {
    null !== t2 && t2.delete();
  }
  function qt(t2, e2, r) {
    if (e2 === r)
      return t2;
    if (void 0 === r.baseClass)
      return null;
    var n2 = qt(t2, e2, r.baseClass);
    return null === n2 ? null : r.downcast(n2);
  }
  function Jt() {
    return Object.keys(Kt).length;
  }
  function Xt() {
    var t2 = [];
    for (var e2 in Kt)
      Kt.hasOwnProperty(e2) && t2.push(Kt[e2]);
    return t2;
  }
  function Zt(t2) {
    Ot = t2, kt.length && Ot && Ot(Wt);
  }
  var Kt = {};
  function Qt(t2, e2) {
    return e2 = (function(t3, e3) {
      for (void 0 === e3 && vt("ptr should not be undefined"); t3.baseClass; )
        e3 = t3.upcast(e3), t3 = t3.baseClass;
      return e3;
    })(t2, e2), Kt[e2];
  }
  function te(t2, e2) {
    return e2.ptrType && e2.ptr || wt("makeClassHandle requires ptr and ptrType"), !!e2.smartPtrType !== !!e2.smartPtr && wt("Both smartPtrType and smartPtr must be specified"), e2.count = {
      value: 1
    }, Dt(Object.create(t2, {
      $$: {
        value: e2
      }
    }));
  }
  function ee(t2) {
    var e2 = this.getPointee(t2);
    if (!e2)
      return this.destructor(t2), null;
    var r = Qt(this.registeredClass, e2);
    if (void 0 !== r) {
      if (0 === r.$$.count.value)
        return r.$$.ptr = e2, r.$$.smartPtr = t2, r.clone();
      var n2 = r.clone();
      return this.destructor(t2), n2;
    }
    function o2() {
      return this.isSmartPointer ? te(this.registeredClass.instancePrototype, {
        ptrType: this.pointeeType,
        ptr: e2,
        smartPtrType: this,
        smartPtr: t2
      }) : te(this.registeredClass.instancePrototype, {
        ptrType: this,
        ptr: t2
      });
    }
    var i2, a = this.registeredClass.getActualType(e2), u = Mt[a];
    if (!u)
      return o2.call(this);
    i2 = this.isConst ? u.constPointerType : u.pointerType;
    var s = qt(e2, this.registeredClass, i2.registeredClass);
    return null === s ? o2.call(this) : this.isSmartPointer ? te(i2.registeredClass.instancePrototype, {
      ptrType: i2,
      ptr: s,
      smartPtrType: this,
      smartPtr: t2
    }) : te(i2.registeredClass.instancePrototype, {
      ptrType: i2,
      ptr: s
    });
  }
  function re(t2, e2, r, n2, o2, i2, a, u, s, c2, f2) {
    this.name = t2, this.registeredClass = e2, this.isReference = r, this.isConst = n2, this.isSmartPointer = o2, this.pointeeType = i2, this.sharingPolicy = a, this.rawGetPointee = u, this.rawConstructor = s, this.rawShare = c2, this.rawDestructor = f2, o2 || void 0 !== e2.baseClass ? this.toWireType = Vt : n2 ? (this.toWireType = Yt, this.destructorFunction = null) : (this.toWireType = zt, this.destructorFunction = null);
  }
  function ne(t2, e2, r) {
    o.hasOwnProperty(t2) || wt("Replacing nonexistant public symbol"), void 0 !== o[t2].overloadTable && void 0 !== r ? o[t2].overloadTable[r] = e2 : (o[t2] = e2, o[t2].argCount = r);
  }
  function oe(t2, e2, r) {
    return t2.includes("j") ? (function(t3, e3, r2) {
      var n2 = o["dynCall_" + t3];
      return r2 && r2.length ? n2.apply(null, [e3].concat(r2)) : n2.call(null, e3);
    })(t2, e2, r) : it(e2).apply(null, r);
  }
  function ie(t2, e2) {
    var r, n2, o2, i2 = (t2 = ct(t2)).includes("j") ? (r = t2, n2 = e2, o2 = [], function() {
      o2.length = arguments.length;
      for (var t3 = 0; t3 < arguments.length; t3++)
        o2[t3] = arguments[t3];
      return oe(r, n2, o2);
    }) : it(e2);
    return "function" != typeof i2 && vt("unknown function pointer with signature " + t2 + ": " + e2), i2;
  }
  var ae = void 0;
  function ue(t2) {
    var e2 = je(t2), r = ct(e2);
    return We(e2), r;
  }
  function se(t2, e2) {
    var r = [], n2 = {};
    throw e2.forEach((function t3(e3) {
      n2[e3] || lt[e3] || (pt[e3] ? pt[e3].forEach(t3) : (r.push(e3), n2[e3] = true));
    })), new ae(t2 + ": " + r.map(ue).join([", "]));
  }
  function ce(t2, e2) {
    for (var r = [], n2 = 0; n2 < t2; n2++)
      r.push(j[(e2 >> 2) + n2]);
    return r;
  }
  function fe(t2) {
    for (; t2.length; ) {
      var e2 = t2.pop();
      t2.pop()(e2);
    }
  }
  function le(t2, e2, r, n2, o2) {
    var i2 = e2.length;
    i2 < 2 && vt("argTypes array size mismatch! Must at least get return value and 'this' types!");
    for (var a = null !== e2[1] && null !== r, u = false, s = 1; s < e2.length; ++s)
      if (null !== e2[s] && void 0 === e2[s].destructorFunction) {
        u = true;
        break;
      }
    var c2 = "void" !== e2[0].name, f2 = "", l2 = "";
    for (s = 0; s < i2 - 2; ++s)
      f2 += (0 !== s ? ", " : "") + "arg" + s, l2 += (0 !== s ? ", " : "") + "arg" + s + "Wired";
    var p2 = "return function " + dt(t2) + "(" + f2 + ") {\nif (arguments.length !== " + (i2 - 2) + ") {\nthrowBindingError('function " + t2 + " called with ' + arguments.length + ' arguments, expected " + (i2 - 2) + " args!');\n}\n";
    u && (p2 += "var destructors = [];\n");
    var d = u ? "destructors" : "null", h = ["throwBindingError", "invoker", "fn", "runDestructors", "retType", "classParam"], y = [vt, n2, o2, fe, e2[0], e2[1]];
    a && (p2 += "var thisWired = classParam.toWireType(" + d + ", this);\n");
    for (s = 0; s < i2 - 2; ++s)
      p2 += "var arg" + s + "Wired = argType" + s + ".toWireType(" + d + ", arg" + s + "); // " + e2[s + 2].name + "\n", h.push("argType" + s), y.push(e2[s + 2]);
    if (a && (l2 = "thisWired" + (l2.length > 0 ? ", " : "") + l2), p2 += (c2 ? "var rv = " : "") + "invoker(fn" + (l2.length > 0 ? ", " : "") + l2 + ");\n", u)
      p2 += "runDestructors(destructors);\n";
    else
      for (s = a ? 1 : 2; s < e2.length; ++s) {
        var m = 1 === s ? "thisWired" : "arg" + (s - 2) + "Wired";
        null !== e2[s].destructorFunction && (p2 += m + "_dtor(" + m + "); // " + e2[s].name + "\n", h.push(m + "_dtor"), y.push(e2[s].destructorFunction));
      }
    return c2 && (p2 += "var ret = retType.fromWireType(rv);\nreturn ret;\n"), p2 += "}\n", h.push(p2), (function(t3, e3) {
      if (!(t3 instanceof Function))
        throw new TypeError("new_ called with constructor type " + typeof t3 + " which is not a function");
      var r2 = ht(t3.name || "unknownFunctionName", (function() {
      }));
      r2.prototype = t3.prototype;
      var n3 = new r2(), o3 = t3.apply(n3, e3);
      return o3 instanceof Object ? o3 : n3;
    })(Function, h).apply(null, y);
  }
  var pe = [], de = [{}, {
    value: void 0
  }, {
    value: null
  }, {
    value: true
  }, {
    value: false
  }];
  function he(t2) {
    t2 > 4 && 0 == --de[t2].refcount && (de[t2] = void 0, pe.push(t2));
  }
  function ye() {
    for (var t2 = 0, e2 = 5; e2 < de.length; ++e2)
      void 0 !== de[e2] && ++t2;
    return t2;
  }
  function me() {
    for (var t2 = 5; t2 < de.length; ++t2)
      if (void 0 !== de[t2])
        return de[t2];
    return null;
  }
  var ve = {
    toValue: function(t2) {
      return t2 || vt("Cannot use deleted val. handle = " + t2), de[t2].value;
    },
    toHandle: function(t2) {
      switch (t2) {
        case void 0:
          return 1;
        case null:
          return 2;
        case true:
          return 3;
        case false:
          return 4;
        default:
          var e2 = pe.length ? pe.pop() : de.length;
          return de[e2] = {
            refcount: 1,
            value: t2
          }, e2;
      }
    }
  };
  function ge(t2) {
    if (null === t2)
      return "null";
    var e2 = typeof t2;
    return "object" === e2 || "array" === e2 || "function" === e2 ? t2.toString() : "" + t2;
  }
  function we(t2, e2) {
    switch (e2) {
      case 2:
        return function(t3) {
          return this.fromWireType(M[t3 >> 2]);
        };
      case 3:
        return function(t3) {
          return this.fromWireType(I[t3 >> 3]);
        };
      default:
        throw new TypeError("Unknown float type: " + t2);
    }
  }
  function be(t2, e2, r) {
    switch (e2) {
      case 0:
        return r ? function(t3) {
          return S[t3];
        } : function(t3) {
          return O[t3];
        };
      case 1:
        return r ? function(t3) {
          return k[t3 >> 1];
        } : function(t3) {
          return W[t3 >> 1];
        };
      case 2:
        return r ? function(t3) {
          return j[t3 >> 2];
        } : function(t3) {
          return R[t3 >> 2];
        };
      default:
        throw new TypeError("Unknown integer type: " + t2);
    }
  }
  var Te = {
    mappings: {},
    buffers: [
      null,
      [],
      []
    ],
    printChar: function(t2, e2) {
      var r = Te.buffers[t2];
      0 === e2 || 10 === e2 ? ((1 === t2 ? v : g)(UTF8ArrayToString(r, 0)), r.length = 0) : r.push(e2);
    },
    varargs: void 0,
    get: function() {
      return Te.varargs += 4, j[Te.varargs - 4 >> 2];
    },
    getStr: function(t2) {
      return UTF8ToString(t2);
    },
    get64: function(t2, e2) {
      return t2;
    }
  };
  function $e(t2) {
    return t2 % 4 == 0 && (t2 % 100 != 0 || t2 % 400 == 0);
  }
  function Pe(t2, e2) {
    for (var r = 0, n2 = 0; n2 <= e2; r += t2[n2++])
      ;
    return r;
  }
  var Ae = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], De = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function Fe(t2, e2) {
    for (var r = new Date(t2.getTime()); e2 > 0; ) {
      var n2 = $e(r.getFullYear()), o2 = r.getMonth(), i2 = (n2 ? Ae : De)[o2];
      if (!(e2 > i2 - r.getDate()))
        return r.setDate(r.getDate() + e2), r;
      e2 -= i2 - r.getDate() + 1, r.setDate(1), o2 < 11 ? r.setMonth(o2 + 1) : (r.setMonth(0), r.setFullYear(r.getFullYear() + 1));
    }
    return r;
  }
  for (var t = new Array(256), e = 0; e < 256; ++e)
    t[e] = String.fromCharCode(e);
  st = t;
  mt = o.BindingError = yt(Error, "BindingError"), gt = o.InternalError = yt(Error, "InternalError"), Rt.prototype.isAliasOf = Ct, Rt.prototype.clone = Ft, Rt.prototype.delete = Et, Rt.prototype.isDeleted = St, Rt.prototype.deleteLater = jt, re.prototype.getPointee = Lt, re.prototype.destructor = Gt, re.prototype.argPackAdvance = 8, re.prototype.readValueFromPointer = Bt, re.prototype.deleteObject = Nt, re.prototype.fromWireType = ee, o.getInheritedInstanceCount = Jt, o.getLiveInheritedInstances = Xt, o.flushPendingDeletes = Wt, o.setDelayFunction = Zt, ae = o.UnboundTypeError = yt(Error, "UnboundTypeError"), o.count_emval_handles = ye, o.get_first_emval = me;
  var Se, import_table_impl = {
    d: function(t2, e2, r, n2) {
      abort("Assertion failed: " + UTF8ToString(t2) + ", at: " + [e2 ? UTF8ToString(e2) : "unknown filename", r, n2 ? UTF8ToString(n2) : "unknown function"]);
    },
    g: function(t2) {
      return ke(t2 + 16) + 16;
    },
    f: function(t2, e2, r) {
      throw new ExceptionInfo(t2).init(e2, r), t2, t2;
    },
    p: function(t2, e2, r, n2, o2) {
    },
    y: function(t2, e2, r, n2, o2) {
      var i2 = ut(r);
      _t(t2, {
        name: e2 = ct(e2),
        fromWireType: function(t3) {
          return !!t3;
        },
        toWireType: function(t3, e3) {
          return e3 ? n2 : o2;
        },
        argPackAdvance: 8,
        readValueFromPointer: function(t3) {
          var n3;
          if (1 === r)
            n3 = S;
          else if (2 === r)
            n3 = k;
          else {
            if (4 !== r)
              throw new TypeError("Unknown boolean type size: " + e2);
            n3 = j;
          }
          return this.fromWireType(n3[t3 >> i2]);
        },
        destructorFunction: null
      });
    },
    A: function(t2, e2, r, n2, o2, i2, a, u, s, c2, f2, l2, p2) {
      f2 = ct(f2), i2 = ie(o2, i2), u && (u = ie(a, u)), c2 && (c2 = ie(s, c2)), p2 = ie(l2, p2);
      var d = dt(f2);
      xt(d, (function() {
        se("Cannot construct " + f2 + " due to unbound types", [n2]);
      })), bt([t2, e2, r], n2 ? [n2] : [], (function(e3) {
        var r2, o3;
        e3 = e3[0], o3 = n2 ? (r2 = e3.registeredClass).instancePrototype : Rt.prototype;
        var a2 = ht(d, (function() {
          if (Object.getPrototypeOf(this) !== s2)
            throw new mt("Use 'new' to construct " + f2);
          if (void 0 === l3.constructor_body)
            throw new mt(f2 + " has no accessible constructor");
          var t3 = l3.constructor_body[arguments.length];
          if (void 0 === t3)
            throw new mt("Tried to invoke ctor of " + f2 + " with invalid number of parameters (" + arguments.length + ") - expected (" + Object.keys(l3.constructor_body).toString() + ") parameters instead!");
          return t3.apply(this, arguments);
        })), s2 = Object.create(o3, {
          constructor: {
            value: a2
          }
        });
        a2.prototype = s2;
        var l3 = new Ut(f2, a2, s2, p2, r2, i2, u, c2), h = new re(f2, l3, true, false, false), y = new re(f2 + "*", l3, false, false, false), m = new re(f2 + " const*", l3, false, true, false);
        return Mt[t2] = {
          pointerType: y,
          constPointerType: m
        }, ne(d, a2), [h, y, m];
      }));
    },
    w: function(t2, e2, r, n2, o2, i2) {
      T(e2 > 0);
      var a = ce(e2, r);
      o2 = ie(n2, o2), bt([], [t2], (function(t3) {
        var r2 = "constructor " + (t3 = t3[0]).name;
        if (void 0 === t3.registeredClass.constructor_body && (t3.registeredClass.constructor_body = []), void 0 !== t3.registeredClass.constructor_body[e2 - 1])
          throw new mt("Cannot register multiple constructors with identical number of parameters (" + (e2 - 1) + ") for class '" + t3.name + "'! Overload resolution is currently only performed using the parameter count, not actual type info!");
        return t3.registeredClass.constructor_body[e2 - 1] = function() {
          se("Cannot construct " + t3.name + " due to unbound types", a);
        }, bt([], a, (function(n3) {
          return n3.splice(1, 0, null), t3.registeredClass.constructor_body[e2 - 1] = le(r2, n3, null, o2, i2), [];
        })), [];
      }));
    },
    c: function(t2, e2, r, n2, o2, i2, a, u) {
      var s = ce(r, n2);
      e2 = ct(e2), i2 = ie(o2, i2), bt([], [t2], (function(t3) {
        var n3 = (t3 = t3[0]).name + "." + e2;
        function o3() {
          se("Cannot call " + n3 + " due to unbound types", s);
        }
        e2.startsWith("@@") && (e2 = Symbol[e2.substring(2)]), u && t3.registeredClass.pureVirtualFunctions.push(e2);
        var c2 = t3.registeredClass.instancePrototype, f2 = c2[e2];
        return void 0 === f2 || void 0 === f2.overloadTable && f2.className !== t3.name && f2.argCount === r - 2 ? (o3.argCount = r - 2, o3.className = t3.name, c2[e2] = o3) : (It(c2, e2, n3), c2[e2].overloadTable[r - 2] = o3), bt([], s, (function(o4) {
          var u2 = le(n3, o4, t3, i2, a);
          return void 0 === c2[e2].overloadTable ? (u2.argCount = r - 2, c2[e2] = u2) : c2[e2].overloadTable[r - 2] = u2, [];
        })), [];
      }));
    },
    x: function(t2, e2) {
      _t(t2, {
        name: e2 = ct(e2),
        fromWireType: function(t3) {
          var e3 = ve.toValue(t3);
          return he(t3), e3;
        },
        toWireType: function(t3, e3) {
          return ve.toHandle(e3);
        },
        argPackAdvance: 8,
        readValueFromPointer: Bt,
        destructorFunction: null
      });
    },
    j: function(t2, e2, r) {
      var n2 = ut(r);
      _t(t2, {
        name: e2 = ct(e2),
        fromWireType: function(t3) {
          return t3;
        },
        toWireType: function(t3, e3) {
          if ("number" != typeof e3 && "boolean" != typeof e3)
            throw new TypeError('Cannot convert "' + ge(e3) + '" to ' + this.name);
          return e3;
        },
        argPackAdvance: 8,
        readValueFromPointer: we(e2, n2),
        destructorFunction: null
      });
    },
    l: function(t2, e2, r, n2, o2, i2) {
      var a = ce(e2, r);
      t2 = ct(t2), o2 = ie(n2, o2), xt(t2, (function() {
        se("Cannot call " + t2 + " due to unbound types", a);
      }), e2 - 1), bt([], a, (function(r2) {
        var n3 = [r2[0], null].concat(r2.slice(1));
        return ne(t2, le(t2, n3, null, o2, i2), e2 - 1), [];
      }));
    },
    b: function(t2, e2, r, n2, o2) {
      e2 = ct(e2), -1 === o2 && (o2 = 4294967295);
      var i2 = ut(r), a = function(t3) {
        return t3;
      };
      if (0 === n2) {
        var u = 32 - 8 * r;
        a = function(t3) {
          return t3 << u >>> u;
        };
      }
      var s = e2.includes("unsigned");
      _t(t2, {
        name: e2,
        fromWireType: a,
        toWireType: function(t3, r2) {
          if ("number" != typeof r2 && "boolean" != typeof r2)
            throw new TypeError('Cannot convert "' + ge(r2) + '" to ' + this.name);
          if (r2 < n2 || r2 > o2)
            throw new TypeError('Passing a number "' + ge(r2) + '" from JS side to C/C++ side to an argument of type "' + e2 + '", which is outside the valid range [' + n2 + ", " + o2 + "]!");
          return s ? r2 >>> 0 : 0 | r2;
        },
        argPackAdvance: 8,
        readValueFromPointer: be(e2, i2, 0 !== n2),
        destructorFunction: null
      });
    },
    a: function(t2, e2, r) {
      var n2 = [Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array][e2];
      function o2(t3) {
        var e3 = R, r2 = e3[t3 >>= 2], o3 = e3[t3 + 1];
        return new n2(E, o3, r2);
      }
      _t(t2, {
        name: r = ct(r),
        fromWireType: o2,
        argPackAdvance: 8,
        readValueFromPointer: o2
      }, {
        ignoreDuplicateRegistrations: true
      });
    },
    k: function(t2, e2) {
      var r = "std::string" === (e2 = ct(e2));
      _t(t2, {
        name: e2,
        fromWireType: function(t3) {
          var e3, n2 = R[t3 >> 2];
          if (r)
            for (var o2 = t3 + 4, i2 = 0; i2 <= n2; ++i2) {
              var a = t3 + 4 + i2;
              if (i2 == n2 || 0 == O[a]) {
                var u = UTF8ToString(o2, a - o2);
                void 0 === e3 ? e3 = u : (e3 += String.fromCharCode(0), e3 += u), o2 = a + 1;
              }
            }
          else {
            var s = new Array(n2);
            for (i2 = 0; i2 < n2; ++i2)
              s[i2] = String.fromCharCode(O[t3 + 4 + i2]);
            e3 = s.join("");
          }
          return We(t3), e3;
        },
        toWireType: function(t3, e3) {
          e3 instanceof ArrayBuffer && (e3 = new Uint8Array(e3));
          var n2 = "string" == typeof e3;
          n2 || e3 instanceof Uint8Array || e3 instanceof Uint8ClampedArray || e3 instanceof Int8Array || vt("Cannot pass non-string to std::string");
          var o2 = (r && n2 ? function() {
            return UTF8CharCount(e3);
          } : function() {
            return e3.length;
          })(), i2 = ke(4 + o2 + 1);
          if (R[i2 >> 2] = o2, r && n2)
            stringToUTF8Array(e3, O, i2 + 4, o2 + 1);
          else if (n2)
            for (var a = 0; a < o2; ++a) {
              var u = e3.charCodeAt(a);
              u > 255 && (We(i2), vt("String has UTF-16 code units that do not fit in 8 bits")), O[i2 + 4 + a] = u;
            }
          else
            for (a = 0; a < o2; ++a)
              O[i2 + 4 + a] = e3[a];
          return null !== t3 && t3.push(We, i2), i2;
        },
        argPackAdvance: 8,
        readValueFromPointer: Bt,
        destructorFunction: function(t3) {
          We(t3);
        }
      });
    },
    e: function(t2, e2, r) {
      var n2, o2, i2, a, u;
      r = ct(r), 2 === e2 ? (n2 = UTF16ArrayToString, o2 = H, a = Y, i2 = function() {
        return W;
      }, u = 1) : 4 === e2 && (n2 = V, o2 = z, a = B, i2 = function() {
        return R;
      }, u = 2), _t(t2, {
        name: r,
        fromWireType: function(t3) {
          for (var r2, o3 = R[t3 >> 2], a2 = i2(), s = t3 + 4, c2 = 0; c2 <= o3; ++c2) {
            var f2 = t3 + 4 + c2 * e2;
            if (c2 == o3 || 0 == a2[f2 >> u]) {
              var l2 = n2(s, f2 - s);
              void 0 === r2 ? r2 = l2 : (r2 += String.fromCharCode(0), r2 += l2), s = f2 + e2;
            }
          }
          return We(t3), r2;
        },
        toWireType: function(t3, n3) {
          "string" != typeof n3 && vt("Cannot pass non-string to C++ string type " + r);
          var i3 = a(n3), s = ke(4 + i3 + e2);
          return R[s >> 2] = i3 >> u, o2(n3, s + 4, i3 + e2), null !== t3 && t3.push(We, s), s;
        },
        argPackAdvance: 8,
        readValueFromPointer: Bt,
        destructorFunction: function(t3) {
          We(t3);
        }
      });
    },
    z: function(t2, e2) {
      _t(t2, {
        isVoid: true,
        name: e2 = ct(e2),
        argPackAdvance: 0,
        fromWireType: function() {
        },
        toWireType: function(t3, e3) {
        }
      });
    },
    m: he,
    n: function(t2) {
      t2 > 4 && (de[t2].refcount += 1);
    },
    o: function(t2, e2) {
      var r, n2, o2;
      n2 = "_emval_take_value", void 0 === (o2 = lt[r = t2]) && vt(n2 + " has unknown type " + ue(r));
      var i2 = (t2 = o2).readValueFromPointer(e2);
      return ve.toHandle(i2);
    },
    h: function() {
      abort("");
    },
    r: function(t2, e2, r) {
      O.copyWithin(t2, e2, e2 + r);
    },
    s: function(t2) {
      O.length, abort("OOM");
    },
    u: function(t2, e2) {
    },
    v: function(t2, e2) {
    },
    i: function(t2, e2, r, n2) {
      for (var o2 = 0, i2 = 0; i2 < r; i2++) {
        var a = j[e2 >> 2], u = j[e2 + 4 >> 2];
        e2 += 8;
        for (var s = 0; s < u; s++)
          Te.printChar(t2, O[a + s]);
        o2 += u;
      }
      return j[n2 >> 2] = o2, 0;
    },
    q: function(t2) {
      t2;
    },
    t: function(t2, e2, r, n2) {
      return Ee(t2, e2, r, n2);
    }
  }, ke = ((function() {
    var import_table = {
      a: import_table_impl
    };
    function updateGlobalBufferAndViews(t2, e2) {
      var r, n2, exports2 = t2.exports;
      o.asm = exports2;
      b = o.asm.B;
      r = b.buffer;
      E = r;
      o.HEAP8 = S = new Int8Array(r), o.HEAP16 = k = new Int16Array(r), o.HEAP32 = j = new Int32Array(r), o.HEAPU8 = O = new Uint8Array(r), o.HEAPU16 = W = new Uint16Array(r), o.HEAPU32 = R = new Uint32Array(r), o.HEAPF32 = M = new Float32Array(r), o.HEAPF64 = I = new Float64Array(r), L = o.asm.D;
      n2 = o.asm.C;
      N.unshift(n2), (function(t3) {
        if (J--, o.monitorRunDependencies && o.monitorRunDependencies(J), 0 == J && (null !== X && (clearInterval(X), X = null), Z)) {
          var e3 = Z;
          Z = null, e3();
        }
      })();
    }
    function load_wasm(t2) {
      updateGlobalBufferAndViews(t2.instance);
    }
    function getBinaryPromise(e2) {
      return (function() {
        if (!w) {
          if (readSync)
            return new Promise((function(t2, e3) {
              readSync(Q, (function(e4) {
                t2(new Uint8Array(e4));
              }), e3);
            }));
        }
        return Promise.resolve().then((function() {
          return getBinary(Q);
        }));
      })().then((function(e3) {
        return WebAssembly.instantiate(e3, import_table);
      })).then((function(t2) {
        return t2;
      })).then(e2, (function(t2) {
        g("failed to asynchronously prepare wasm: " + t2, Q), abort(t2);
      }));
    }
    if (J++, o.monitorRunDependencies && o.monitorRunDependencies(J), o.instantiateWasm)
      try {
        return o.instantiateWasm(import_table, updateGlobalBufferAndViews);
      } catch (t2) {
        return g("Module.instantiateWasm callback failed with error: " + t2), false;
      }
    w || "function" != typeof WebAssembly.instantiate || isDataURI(Q) || isFileURI(Q) || getBinaryPromise(load_wasm);
  })(), o.___wasm_call_ctors = function() {
    return (o.___wasm_call_ctors = o.asm.C).apply(null, arguments);
  }, o._malloc = function() {
    return (ke = o._malloc = o.asm.E).apply(null, arguments);
  }), We = o._free = function() {
    return (We = o._free = o.asm.F).apply(null, arguments);
  }, je = o.___getTypeName = function() {
    return (je = o.___getTypeName = o.asm.G).apply(null, arguments);
  };
  o.___embind_register_native_and_builtin_types = function() {
    return (o.___embind_register_native_and_builtin_types = o.asm.H).apply(null, arguments);
  }, o.dynCall_jiji = function() {
    return (o.dynCall_jiji = o.asm.I).apply(null, arguments);
  }, o.dynCall_iiiiij = function() {
    return (o.dynCall_iiiiij = o.asm.J).apply(null, arguments);
  }, o.dynCall_iiiiijj = function() {
    return (o.dynCall_iiiiijj = o.asm.K).apply(null, arguments);
  }, o.dynCall_iiiiiijj = function() {
    return (o.dynCall_iiiiiijj = o.asm.L).apply(null, arguments);
  }, o.dynCall_viijii = function() {
    return (o.dynCall_viijii = o.asm.M).apply(null, arguments);
  };
  function ExitStatus(t2) {
    this.name = "ExitStatus", this.message = "Program terminated with exit(" + t2 + ")", this.status = t2;
  }
  function doRun(t2) {
    function postRun() {
      Se || (Se = true, o.calledRun = true, C || (true, callRuntimeCallbacks(N), o.onRuntimeInitialized && o.onRuntimeInitialized(), (function() {
        if (o.postRun)
          for ("function" == typeof o.postRun && (o.postRun = [o.postRun]); o.postRun.length; )
            t3 = o.postRun.shift(), q.unshift(t3);
        var t3;
        callRuntimeCallbacks(q);
      })()));
    }
    t2 = t2 || l;
    J > 0 || (!(function preRun() {
      if (o.preRun)
        for ("function" == typeof o.preRun && (o.preRun = [o.preRun]); o.preRun.length; )
          t3 = o.preRun.shift(), G.unshift(t3);
      var t3;
      callRuntimeCallbacks(G);
    })(), J > 0 || (o.setStatus ? (o.setStatus("Running..."), setTimeout((function() {
      setTimeout((function() {
        o.setStatus("");
      }), 1), postRun();
    }), 1)) : postRun()));
  }
  if (Z = function t2() {
    Se || doRun(), Se || (Z = t2);
  }, o.run = doRun, o.preInit)
    for ("function" == typeof o.preInit && (o.preInit = [o.preInit]); o.preInit.length > 0; )
      o.preInit.pop()();
  doRun();
  return o;
});
const RUNTIME_INSTANTIATE_TIMEOUT = 5000;
let runtimePromise = null;
function instantiateRuntime() {
  if (runtimePromise) return runtimePromise;
  const pending = new Promise((resolve, reject) => {
    let settled = false;
    let monitor = null;
    let timeoutId = null;
    const cleanup = () => {
      if (monitor !== null) {
        clearInterval(monitor);
        monitor = null;
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    let fpRuntime;
    try {
      fpRuntime = AudioFingerprintRuntime();
    } catch (error) {
      fail(error);
      return;
    }
    const checkReady = () => {
      if (settled) return true;
      if (fpRuntime && typeof fpRuntime.ExtractQueryFP == "function") {
        settled = true;
        cleanup();
        resolve(fpRuntime);
        return true;
      }
      return false;
    };
    if (checkReady()) return;
    monitor = setInterval(() => {
      checkReady();
    }, 20);
    timeoutId = setTimeout(() => {
      fail(new Error("音频指纹模块初始化超时"));
    }, RUNTIME_INSTANTIATE_TIMEOUT);
  }).catch((error) => {
    // 失败或超时后清空缓存，允许下一次调用重新初始化
    if (runtimePromise === pending) runtimePromise = null;
    throw error;
  });
  runtimePromise = pending;
  return pending;
}
function GenerateFP(floatArray) {
  let PCMBuffer = Float32Array.from(floatArray);
  console.info("[afp] input samples n=", PCMBuffer.length);
  const pendingRuntime = instantiateRuntime();
  return pendingRuntime
    .then((fpRuntime) => {
      console.info("[afp] begin fingerprinting");
      let fp_vector = fpRuntime.ExtractQueryFP(PCMBuffer.buffer);
      let result_buf = new Uint8Array(fp_vector.size());
      for (let t = 0; t < fp_vector.size(); t++)
        result_buf[t] = fp_vector.get(t);
      return globalThis.b64encode(result_buf);
    })
    .catch((error) => {
      // 运行时异常时清空缓存，确保下一次识别可以重新初始化
      if (runtimePromise === pendingRuntime) runtimePromise = null;
      throw error;
    });
}
if (typeof exports != "undefined")
  exports.GenerateFP = GenerateFP;
