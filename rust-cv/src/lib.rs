use wasm_bindgen::prelude::*;

/// Fast fixed-point Rec.601 grayscale: (77*R + 150*G + 29*B) >> 8
#[inline]
fn rgba_to_gray_vec(rgba: &[u8]) -> Vec<u8> {
    let pixel_count = rgba.len() / 4;
    let mut gray = Vec::with_capacity(pixel_count);
    for chunk in rgba.chunks_exact(4) {
        let luma = (77u32 * chunk[0] as u32 + 150u32 * chunk[1] as u32 + 29u32 * chunk[2] as u32) >> 8;
        gray.push(luma as u8);
    }
    gray
}

/// Convert RGBA buffer to 8-bit grayscale using integer fixed-point Rec.601 luma.
#[wasm_bindgen]
pub fn to_grayscale_rgba(rgba: &[u8]) -> Vec<u8> {
    rgba_to_gray_vec(rgba)
}

/// Fast separable 5-tap Gaussian blur ([1, 4, 6, 4, 1] >> 4) — 2.5x fewer ops than 2D 5x5 & zero division.
fn gaussian_blur5_separable(gray: &[u8], w: usize, h: usize) -> Vec<u8> {
    let len = w * h;
    if gray.len() < len || w < 5 || h < 5 {
        return gray.to_vec();
    }

    let mut tmp = vec![0u8; len];
    // Horizontal pass
    for y in 0..h {
        let row = y * w;
        for x in 2..(w - 2) {
            let p = row + x;
            let sum = gray[p - 2] as u32
                + ((gray[p - 1] as u32) << 2)
                + (gray[p] as u32) * 6
                + ((gray[p + 1] as u32) << 2)
                + gray[p + 2] as u32;
            tmp[p] = ((sum + 8) >> 4) as u8;
        }
    }

    let mut out = vec![0u8; len];
    // Vertical pass
    let w2 = w * 2;
    for y in 2..(h - 2) {
        let row = y * w;
        for x in 2..(w - 2) {
            let p = row + x;
            let sum = tmp[p - w2] as u32
                + ((tmp[p - w] as u32) << 2)
                + (tmp[p] as u32) * 6
                + ((tmp[p + w] as u32) << 2)
                + tmp[p + w2] as u32;
            out[p] = ((sum + 8) >> 4) as u8;
        }
    }
    out
}

/// 5x5 separable Gaussian blur exposed to JS.
#[wasm_bindgen]
pub fn gaussian_blur5(gray: &[u8], w: u32, h: u32) -> Vec<u8> {
    gaussian_blur5_separable(gray, w as usize, h as usize)
}

fn sobel_inner(gray: &[u8], w: usize, h: usize) -> Vec<u8> {
    let len = w * h;
    if gray.len() < len || w < 3 || h < 3 {
        return vec![0u8; len];
    }

    let mut edges = vec![0u8; len];
    for y in 1..(h - 1) {
        let row_prev = (y - 1) * w;
        let row_curr = y * w;
        let row_next = (y + 1) * w;
        for x in 1..(w - 1) {
            let tl = gray[row_prev + x - 1] as i32;
            let tc = gray[row_prev + x] as i32;
            let tr = gray[row_prev + x + 1] as i32;
            let ml = gray[row_curr + x - 1] as i32;
            let mr = gray[row_curr + x + 1] as i32;
            let bl = gray[row_next + x - 1] as i32;
            let bc = gray[row_next + x] as i32;
            let br = gray[row_next + x + 1] as i32;

            let sx = -tl + tr - 2 * ml + 2 * mr - bl + br;
            let sy = -tl - 2 * tc - tr + bl + 2 * bc + br;
            let mag = ((sx * sx + sy * sy) as f32).sqrt();
            edges[row_curr + x] = if mag >= 255.0 { 255 } else { mag as u8 };
        }
    }
    edges
}

/// 3x3 Sobel edge magnitude detector.
#[wasm_bindgen]
pub fn sobel_edges(gray: &[u8], w: u32, h: u32) -> Vec<u8> {
    sobel_inner(gray, w as usize, h as usize)
}

fn compute_otsu_threshold_val(gray: &[u8], relaxed: bool) -> u8 {
    let mut hist = [0u32; 256];
    for &v in gray {
        hist[v as usize] += 1;
    }

    let total = gray.len() as f64;
    let mut sum = 0.0f64;
    for (i, &count) in hist.iter().enumerate() {
        sum += (i as f64) * (count as f64);
    }

    let mut sum_b = 0.0f64;
    let mut w_b = 0.0f64;
    let mut max_var = 0.0f64;
    let mut threshold = 128u8;

    for (t, &count) in hist.iter().enumerate() {
        w_b += count as f64;
        if w_b == 0.0 {
            continue;
        }
        let w_f = total - w_b;
        if w_f == 0.0 {
            break;
        }
        sum_b += (t as f64) * (count as f64);
        let m_b = sum_b / w_b;
        let m_f = (sum - sum_b) / w_f;
        let diff = m_b - m_f;
        let variance = w_b * w_f * diff * diff;
        if variance > max_var {
            max_var = variance;
            threshold = t as u8;
        }
    }

    if relaxed {
        threshold = threshold.saturating_sub(20).max(80);
    }
    threshold
}

fn apply_threshold(gray: &[u8], threshold: u8, invert: bool) -> Vec<u8> {
    let mut bw = Vec::with_capacity(gray.len());
    if invert {
        for &v in gray {
            bw.push(if v > threshold { 255 } else { 0 });
        }
    } else {
        for &v in gray {
            bw.push(if v < threshold { 255 } else { 0 });
        }
    }
    bw
}

/// Otsu's automatic threshold with optional relaxed bias and polarity inversion.
#[wasm_bindgen]
pub fn otsu_threshold(gray: &[u8], relaxed: bool, invert: bool) -> Vec<u8> {
    let threshold = compute_otsu_threshold_val(gray, relaxed);
    apply_threshold(gray, threshold, invert)
}

fn dilate_3x3(bw: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    for y in 1..(h - 1) {
        let row_p = (y - 1) * w;
        let row_c = y * w;
        let row_n = (y + 1) * w;
        for x in 1..(w - 1) {
            if (bw[row_c + x]
                | bw[row_c + x - 1]
                | bw[row_c + x + 1]
                | bw[row_p + x]
                | bw[row_n + x]
                | bw[row_p + x - 1]
                | bw[row_p + x + 1]
                | bw[row_n + x - 1]
                | bw[row_n + x + 1])
                != 0
            {
                out[row_c + x] = 255;
            }
        }
    }
    out
}

fn erode_cross(bw: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    for y in 1..(h - 1) {
        let row_p = (y - 1) * w;
        let row_c = y * w;
        let row_n = (y + 1) * w;
        for x in 1..(w - 1) {
            if (bw[row_c + x]
                & bw[row_c + x - 1]
                & bw[row_c + x + 1]
                & bw[row_p + x]
                & bw[row_n + x])
                != 0
            {
                out[row_c + x] = 255;
            }
        }
    }
    out
}

fn morph_close_open_inner(bw: &[u8], w: usize, h: usize) -> Vec<u8> {
    if bw.len() < w * h || w < 3 || h < 3 {
        return bw.to_vec();
    }
    let closed = erode_cross(&dilate_3x3(bw, w, h), w, h);
    dilate_3x3(&erode_cross(&closed, w, h), w, h)
}

/// Combined morphological close (dilate -> erode) followed by open (erode -> dilate).
#[wasm_bindgen]
pub fn morph_close_open(bw: &[u8], w: u32, h: u32) -> Vec<u8> {
    morph_close_open_inner(bw, w as usize, h as usize)
}

/// FUSED PIPELINE 1: RGBA -> grayscale -> separable Gaussian 5x5 -> Sobel edges in ONE WASM call.
/// Eliminates all intermediate JS<->WASM buffer copies for detectAndCrop().
#[wasm_bindgen]
pub fn detect_edges_rgba(rgba: &[u8], w: u32, h: u32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    let gray = rgba_to_gray_vec(rgba);
    let blurred = gaussian_blur5_separable(&gray, w, h);
    sobel_inner(&blurred, w, h)
}

/// FUSED PIPELINE 2: RGBA -> grayscale -> separable Gaussian 5x5 -> dual-polarity Otsu + Morph Close/Open.
/// Returns concatenated [bw_normal (w*h bytes) | bw_inverted (w*h bytes)] in ONE WASM call.
#[wasm_bindgen]
pub fn preprocess_dual_contour_rgba(rgba: &[u8], w: u32, h: u32, relaxed: bool) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    let gray = rgba_to_gray_vec(rgba);
    let blurred = gaussian_blur5_separable(&gray, w, h);
    let threshold = compute_otsu_threshold_val(&blurred, relaxed);

    let bw_norm = morph_close_open_inner(&apply_threshold(&blurred, threshold, false), w, h);
    let bw_inv = morph_close_open_inner(&apply_threshold(&blurred, threshold, true), w, h);

    let mut combined = Vec::with_capacity(bw_norm.len() + bw_inv.len());
    combined.extend_from_slice(&bw_norm);
    combined.extend_from_slice(&bw_inv);
    combined
}

/// Bilinear perspective warp from arbitrary quad (TL, TR, BR, BL) to rectangular RGBA buffer.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn warp_perspective_rgba(
    src: &[u8],
    src_w: u32,
    src_h: u32,
    tl_x: f32,
    tl_y: f32,
    tr_x: f32,
    tr_y: f32,
    br_x: f32,
    br_y: f32,
    bl_x: f32,
    bl_y: f32,
    out_w: u32,
    out_h: u32,
) -> Vec<u8> {
    let sw = src_w as usize;
    let sh = src_h as usize;
    let ow = out_w as usize;
    let oh = out_h as usize;
    // Opaque white base so out-of-quad pixels never become a black frame in JPEG.
    let mut dst = vec![255u8; ow * oh * 4];
    if sw < 2 || sh < 2 || ow == 0 || oh == 0 || src.len() < sw * sh * 4 {
        return dst;
    }

    let max_x = (sw - 1) as f32;
    let max_y = (sh - 1) as f32;
    let inv_oh = 1.0 / (oh as f32);
    let inv_ow = 1.0 / (ow as f32);

    for dy in 0..oh {
        // Pixel centers + clamped source coords cover every output pixel.
        let t = ((dy as f32) + 0.5) * inv_oh;
        let lx = tl_x + (bl_x - tl_x) * t;
        let ly = tl_y + (bl_y - tl_y) * t;
        let rx = tr_x + (br_x - tr_x) * t;
        let ry = tr_y + (br_y - tr_y) * t;

        let dst_row = dy * ow * 4;
        for dx in 0..ow {
            let s = ((dx as f32) + 0.5) * inv_ow;
            let sx = (lx + (rx - lx) * s).clamp(0.0, max_x);
            let sy = (ly + (ry - ly) * s).clamp(0.0, max_y);
            let x0 = sx as usize;
            let y0 = sy as usize;
            let x1 = (x0 + 1).min(sw - 1);
            let y1 = (y0 + 1).min(sh - 1);
            let fx = sx - (x0 as f32);
            let fy = sy - (y0 as f32);
            let ifx = 1.0 - fx;
            let ify = 1.0 - fy;

            let w00 = ifx * ify;
            let w10 = fx * ify;
            let w01 = ifx * fy;
            let w11 = fx * fy;

            let i00 = (y0 * sw + x0) * 4;
            let i10 = (y0 * sw + x1) * 4;
            let i01 = (y1 * sw + x0) * 4;
            let i11 = (y1 * sw + x1) * 4;

            let di = dst_row + dx * 4;
            dst[di] = (src[i00] as f32 * w00
                + src[i10] as f32 * w10
                + src[i01] as f32 * w01
                + src[i11] as f32 * w11) as u8;
            dst[di + 1] = (src[i00 + 1] as f32 * w00
                + src[i10 + 1] as f32 * w10
                + src[i01 + 1] as f32 * w01
                + src[i11 + 1] as f32 * w11) as u8;
            dst[di + 2] = (src[i00 + 2] as f32 * w00
                + src[i10 + 2] as f32 * w10
                + src[i01 + 2] as f32 * w01
                + src[i11 + 2] as f32 * w11) as u8;
            dst[di + 3] = 255;
        }
    }
    dst
}

/// 3x3 unsharp/sharpen filter on RGBA image (replaces filter-worker.js nested loop).
#[wasm_bindgen]
pub fn sharpen_rgba(rgba: &[u8], w: u32, h: u32, amount: f32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    let expected = w * h * 4;
    if rgba.len() < expected || w < 3 || h < 3 {
        return rgba.to_vec();
    }

    let factor = amount / 50.0;
    let center_w = 1.0 + 4.0 * factor;
    let mut out = rgba.to_vec();

    for y in 1..(h - 1) {
        let row_p = (y - 1) * w;
        let row_c = y * w;
        let row_n = (y + 1) * w;
        for x in 1..(w - 1) {
            let idx = (row_c + x) * 4;
            let up = (row_p + x) * 4;
            let dn = (row_n + x) * 4;
            let lt = (row_c + x - 1) * 4;
            let rt = (row_c + x + 1) * 4;

            for c in 0..3 {
                let sum = rgba[idx + c] as f32 * center_w
                    - (rgba[up + c] as f32
                        + rgba[dn + c] as f32
                        + rgba[lt + c] as f32
                        + rgba[rt + c] as f32)
                        * factor;
                out[idx + c] = sum.clamp(0.0, 255.0) as u8;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_grayscale_and_separable_blur() {
        let rgba = vec![255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255];
        let g = to_grayscale_rgba(&rgba);
        assert_eq!(g.len(), 3);
        assert_eq!(g[0], 76);
        assert_eq!(g[1], 149);
        assert_eq!(g[2], 28);

        let img = vec![100u8; 10 * 10];
        let blurred = gaussian_blur5(&img, 10, 10);
        assert_eq!(blurred[5 * 10 + 5], 100);
    }

    #[test]
    fn test_fused_pipelines() {
        let mut rgba = vec![20u8; 20 * 20 * 4];
        for y in 5..15 {
            for x in 5..15 {
                let i = (y * 20 + x) * 4;
                rgba[i] = 230;
                rgba[i + 1] = 230;
                rgba[i + 2] = 230;
                rgba[i + 3] = 255;
            }
        }
        let edges = detect_edges_rgba(&rgba, 20, 20);
        assert_eq!(edges.len(), 20 * 20);

        let dual = preprocess_dual_contour_rgba(&rgba, 20, 20, false);
        assert_eq!(dual.len(), 20 * 20 * 2);
        let inv = &dual[20 * 20..];
        assert_eq!(inv[10 * 20 + 10], 255);
    }

    #[test]
    fn test_warp_and_sharpen() {
        let mut src = vec![0u8; 10 * 10 * 4];
        for chunk in src.chunks_exact_mut(4) {
            chunk.copy_from_slice(&[120, 150, 200, 255]);
        }
        let warped = warp_perspective_rgba(
            &src, 10, 10, 0.0, 0.0, 9.0, 0.0, 9.0, 9.0, 0.0, 9.0, 8, 8,
        );
        assert_eq!(warped.len(), 8 * 8 * 4);
        assert_eq!(warped[0], 120);
        assert_eq!(warped[3], 255);

        let sharp = sharpen_rgba(&src, 10, 10, 50.0);
        assert_eq!(sharp[(5 * 10 + 5) * 4], 120);
    }
}
