/* 칸소리 민원 창구 — image.js (v: 20261212f)
   사진 1장씩 순차 처리: 최대 1280px, JPEG 200KB 이하 품질 루프, EXIF(회전·위치) 제거,
   장당 5초 타임아웃. iOS HEIC/고화질에서 멈추지 않도록 모든 단계에 예외 처리를 둔다. */
(function () {
  var K = (window.KM = window.KM || {});
  var U = K.util;

  var MAX_EDGE = 1280;
  var MAX_BYTES = 200 * 1024;
  var TIMEOUT_MS = 5000;

  function timeoutAfter(ms, label) {
    return new Promise(function (_, reject) {
      setTimeout(function () {
        var e = new Error(label || 'timeout');
        e.code = 'timeout';
        reject(e);
      }, ms);
    });
  }

  function race(promise, ms, label) {
    return Promise.race([promise, timeoutAfter(ms, label)]);
  }

  function loadViaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      var done = false;
      function fail(e) {
        if (done) return;
        done = true;
        try { URL.revokeObjectURL(url); } catch (x) {}
        reject(e || new Error('decode'));
      }
      img.onload = function () {
        if (done) return;
        done = true;
        resolve({
          w: img.naturalWidth || img.width,
          h: img.naturalHeight || img.height,
          draw: function (ctx, w, h) { ctx.drawImage(img, 0, 0, w, h); },
          release: function () { try { URL.revokeObjectURL(url); } catch (x) {} }
        });
      };
      img.onerror = function () { fail(new Error('decode')); };
      img.src = url;
    });
  }

  function loadBitmap(file) {
    if (!window.createImageBitmap) return loadViaImg(file);
    var p;
    try {
      p = createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      p = createImageBitmap(file);
    }
    return p.then(function (bmp) {
      return {
        w: bmp.width,
        h: bmp.height,
        draw: function (ctx, w, h) { ctx.drawImage(bmp, 0, 0, w, h); },
        release: function () { try { bmp.close(); } catch (x) {} }
      };
    }).catch(function () {
      return loadViaImg(file);
    });
  }

  function toBlob(canvas, quality) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (b) {
          if (b) resolve(b); else reject(new Error('encode'));
        }, 'image/jpeg', quality);
      } catch (e) { reject(e); }
    });
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // 한 장 압축: 품질 루프 → 그래도 크면 크기 축소 후 재시도
  function compress(src) {
    var scale = Math.min(1, MAX_EDGE / Math.max(src.w, src.h));
    var w = Math.max(1, Math.round(src.w * scale));
    var h = Math.max(1, Math.round(src.h * scale));

    function attempt(dimW, dimH, round) {
      var canvas = makeCanvas(dimW, dimH);
      var ctx = canvas.getContext('2d');
      if (!ctx) return Promise.reject(new Error('canvas'));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dimW, dimH);
      try {
        src.draw(ctx, dimW, dimH);
      } catch (e) {
        return Promise.reject(new Error('draw'));
      }
      var q = 0.82;
      function step() {
        return toBlob(canvas, q).then(function (blob) {
          if (blob.size <= MAX_BYTES) {
            return { blob: blob, width: dimW, height: dimH, quality: q };
          }
          if (q > 0.42) {
            q = Math.round((q - 0.1) * 100) / 100;
            return step();
          }
          return null;
        });
      }
      return step().then(function (out) {
        if (out) return out;
        if (round >= 4 || dimW <= 360) return null;
        var nw = Math.max(1, Math.round(dimW * 0.82));
        var nh = Math.max(1, Math.round(dimH * 0.82));
        canvas.width = 1; canvas.height = 1;
        return attempt(nw, nh, round + 1);
      }, function (err) {
        if (round >= 4 || dimW <= 360) throw err;
        return attempt(Math.max(1, Math.round(dimW * 0.82)), Math.max(1, Math.round(dimH * 0.82)), round + 1);
      });
    }

    return attempt(w, h, 0);
  }

  /**
   * 파일 1장 → 200KB 이하 JPEG Blob (순차 호출 전제)
   * @returns Promise<{blob, width, height, preview}>
   */
  function prepare(file) {
    if (!file || !/^image\//.test(file.type || '')) {
      var e0 = new Error('not_image'); e0.code = 'not_image';
      return Promise.reject(e0);
    }
    var work = loadBitmap(file).then(function (src) {
      if (!src.w || !src.h) {
        src.release();
        var e1 = new Error('decode'); e1.code = 'decode';
        throw e1;
      }
      return compress(src).then(function (out) {
        src.release();
        if (!out) {
          var e2 = new Error('too_large'); e2.code = 'too_large';
          throw e2;
        }
        var url = '';
        try { url = URL.createObjectURL(out.blob); } catch (x) {}
        return { blob: out.blob, width: out.width, height: out.height, preview: url };
      });
    });
    return race(work, TIMEOUT_MS, 'timeout').catch(function (err) {
      if (err && err.code) throw err;
      var e3 = new Error(err && err.message ? err.message : 'failed');
      e3.code = 'decode';
      throw e3;
    });
  }

  K.image = { prepare: prepare, MAX_BYTES: MAX_BYTES, MAX_EDGE: MAX_EDGE };
})();
