/* @ts-self-types="./webscanner_cv.d.ts" */

/**
 * FUSED PIPELINE 1: RGBA -> grayscale -> separable Gaussian 5x5 -> Sobel edges in ONE WASM call.
 * Eliminates all intermediate JS<->WASM buffer copies for detectAndCrop().
 * @param {Uint8Array | number[]} rgba
 * @param {number} w
 * @param {number} h
 * @returns {Uint8Array}
 */
export function detect_edges_rgba(rgba, w, h) {
    const val2 = +w;
    const val3 = +h;
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.detect_edges_rgba(ptr0, len0, val2, val3);
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * 5x5 separable Gaussian blur exposed to JS.
 * @param {Uint8Array | number[]} gray
 * @param {number} w
 * @param {number} h
 * @returns {Uint8Array}
 */
export function gaussian_blur5(gray, w, h) {
    const val2 = +w;
    const val3 = +h;
    const ptr0 = passArray8ToWasm0(gray, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.gaussian_blur5(ptr0, len0, val2, val3);
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * Combined morphological close (dilate -> erode) followed by open (erode -> dilate).
 * @param {Uint8Array | number[]} bw
 * @param {number} w
 * @param {number} h
 * @returns {Uint8Array}
 */
export function morph_close_open(bw, w, h) {
    const val2 = +w;
    const val3 = +h;
    const ptr0 = passArray8ToWasm0(bw, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.morph_close_open(ptr0, len0, val2, val3);
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * Otsu's automatic threshold with optional relaxed bias and polarity inversion.
 * @param {Uint8Array | number[]} gray
 * @param {boolean} relaxed
 * @param {boolean} invert
 * @returns {Uint8Array}
 */
export function otsu_threshold(gray, relaxed, invert) {
    const val2 = +relaxed;
    const val3 = +invert;
    const ptr0 = passArray8ToWasm0(gray, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.otsu_threshold(ptr0, len0, val2, val3);
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * FUSED PIPELINE 2: RGBA -> grayscale -> separable Gaussian 5x5 -> dual-polarity Otsu + Morph Close/Open.
 * Returns concatenated [bw_normal (w*h bytes) | bw_inverted (w*h bytes)] in ONE WASM call.
 * @param {Uint8Array | number[]} rgba
 * @param {number} w
 * @param {number} h
 * @param {boolean} relaxed
 * @returns {Uint8Array}
 */
export function preprocess_dual_contour_rgba(rgba, w, h, relaxed) {
    const val2 = +w;
    const val3 = +h;
    const val4 = +relaxed;
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.preprocess_dual_contour_rgba(ptr0, len0, val2, val3, val4);
    var v5 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v5;
}

/**
 * 3x3 unsharp/sharpen filter on RGBA image (replaces filter-worker.js nested loop).
 * @param {Uint8Array | number[]} rgba
 * @param {number} w
 * @param {number} h
 * @param {number} amount
 * @returns {Uint8Array}
 */
export function sharpen_rgba(rgba, w, h, amount) {
    const val2 = +w;
    const val3 = +h;
    const val4 = +amount;
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.sharpen_rgba(ptr0, len0, val2, val3, val4);
    var v5 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v5;
}

/**
 * 3x3 Sobel edge magnitude detector.
 * @param {Uint8Array | number[]} gray
 * @param {number} w
 * @param {number} h
 * @returns {Uint8Array}
 */
export function sobel_edges(gray, w, h) {
    const val2 = +w;
    const val3 = +h;
    const ptr0 = passArray8ToWasm0(gray, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.sobel_edges(ptr0, len0, val2, val3);
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * Convert RGBA buffer to 8-bit grayscale using integer fixed-point Rec.601 luma.
 * @param {Uint8Array | number[]} rgba
 * @returns {Uint8Array}
 */
export function to_grayscale_rgba(rgba) {
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.to_grayscale_rgba(ptr0, len0);
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * Bilinear perspective warp from arbitrary quad (TL, TR, BR, BL) to rectangular RGBA buffer.
 * @param {Uint8Array | number[]} src
 * @param {number} src_w
 * @param {number} src_h
 * @param {number} tl_x
 * @param {number} tl_y
 * @param {number} tr_x
 * @param {number} tr_y
 * @param {number} br_x
 * @param {number} br_y
 * @param {number} bl_x
 * @param {number} bl_y
 * @param {number} out_w
 * @param {number} out_h
 * @returns {Uint8Array}
 */
export function warp_perspective_rgba(src, src_w, src_h, tl_x, tl_y, tr_x, tr_y, br_x, br_y, bl_x, bl_y, out_w, out_h) {
    const val2 = +src_w;
    const val3 = +src_h;
    const val4 = +tl_x;
    const val5 = +tl_y;
    const val6 = +tr_x;
    const val7 = +tr_y;
    const val8 = +br_x;
    const val9 = +br_y;
    const val10 = +bl_x;
    const val11 = +bl_y;
    const val12 = +out_w;
    const val13 = +out_h;
    const ptr0 = passArray8ToWasm0(src, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.warp_perspective_rgba(ptr0, len0, val2, val3, val4, val5, val6, val7, val8, val9, val10, val11, val12, val13);
    var v14 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v14;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./webscanner_cv_bg.js": import0,
    };
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('webscanner_cv_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
