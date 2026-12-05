/* tslint:disable */
/* eslint-disable */

/**
 * FUSED PIPELINE 1: RGBA -> grayscale -> separable Gaussian 5x5 -> Sobel edges in ONE WASM call.
 * Eliminates all intermediate JS<->WASM buffer copies for detectAndCrop().
 */
export function detect_edges_rgba(rgba: Uint8Array | number[], w: number, h: number): Uint8Array;

/**
 * 5x5 separable Gaussian blur exposed to JS.
 */
export function gaussian_blur5(gray: Uint8Array | number[], w: number, h: number): Uint8Array;

/**
 * Combined morphological close (dilate -> erode) followed by open (erode -> dilate).
 */
export function morph_close_open(bw: Uint8Array | number[], w: number, h: number): Uint8Array;

/**
 * Otsu's automatic threshold with optional relaxed bias and polarity inversion.
 */
export function otsu_threshold(gray: Uint8Array | number[], relaxed: boolean, invert: boolean): Uint8Array;

/**
 * FUSED PIPELINE 2: RGBA -> grayscale -> separable Gaussian 5x5 -> dual-polarity Otsu + Morph Close/Open.
 * Returns concatenated [bw_normal (w*h bytes) | bw_inverted (w*h bytes)] in ONE WASM call.
 */
export function preprocess_dual_contour_rgba(rgba: Uint8Array | number[], w: number, h: number, relaxed: boolean): Uint8Array;

/**
 * 3x3 unsharp/sharpen filter on RGBA image (replaces filter-worker.js nested loop).
 */
export function sharpen_rgba(rgba: Uint8Array | number[], w: number, h: number, amount: number): Uint8Array;

/**
 * 3x3 Sobel edge magnitude detector.
 */
export function sobel_edges(gray: Uint8Array | number[], w: number, h: number): Uint8Array;

/**
 * Convert RGBA buffer to 8-bit grayscale using integer fixed-point Rec.601 luma.
 */
export function to_grayscale_rgba(rgba: Uint8Array | number[]): Uint8Array;

/**
 * Bilinear perspective warp from arbitrary quad (TL, TR, BR, BL) to rectangular RGBA buffer.
 */
export function warp_perspective_rgba(src: Uint8Array | number[], src_w: number, src_h: number, tl_x: number, tl_y: number, tr_x: number, tr_y: number, br_x: number, br_y: number, bl_x: number, bl_y: number, out_w: number, out_h: number): Uint8Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly detect_edges_rgba: (a: number, b: number, c: number, d: number) => [number, number];
    readonly gaussian_blur5: (a: number, b: number, c: number, d: number) => [number, number];
    readonly morph_close_open: (a: number, b: number, c: number, d: number) => [number, number];
    readonly otsu_threshold: (a: number, b: number, c: number, d: number) => [number, number];
    readonly preprocess_dual_contour_rgba: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly sharpen_rgba: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly sobel_edges: (a: number, b: number, c: number, d: number) => [number, number];
    readonly to_grayscale_rgba: (a: number, b: number) => [number, number];
    readonly warp_perspective_rgba: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
