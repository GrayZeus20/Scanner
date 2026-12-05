use wasm_bindgen::prelude::*;

/// Convert RGBA buffer to 8-bit grayscale using Rec.601 luma coefficients.
#[wasm_bindgen]
pub fn to_grayscale_rgba(rgba: &[u8]) -> Vec<u8> {
    let pixel_count = rgba.len() / 4;
    let mut gray = Vec::with_capacity(pixel_count);
    for chunk in rgba.chunks_exact(4) {
        let r = chunk[0] as f32;
        let g = chunk[1] as f32;
        let b = chunk[2] as f32;
        gray.push((r * 0.299 + g * 0.587 + b * 0.114) as u8);
    }
    gray
}

/// 5x5 Gaussian blur (integer kernel divided by 273) matching edge-detection.js.
#[wasm_bindgen]
pub fn gaussian_blur5(gray: &[u8], w: u32, h: u32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    let len = w * h;
    if gray.len() < len || w < 5 || h < 5 {
        return gray.to_vec();
    }

    const K: [u32; 25] = [
        1, 4, 7, 4, 1,
        4, 16, 26, 16, 4,
        7, 26, 41, 26, 7,
        4, 16, 26, 16, 4,
        1, 4, 7, 4, 1,
    ];

    let mut out = vec![0u8; len];
    for y in 2..(h - 2) {
        let row_out = y * w;
        for x in 2..(w - 2) {
            let mut sum: u32 = 0;
            let mut ki = 0usize;
            for ky in 0..5usize {
                let row = (y + ky - 2) * w + (x - 2);
                for kx in 0..5usize {
                    sum += gray[row + kx] as u32 * K[ki];
                    ki += 1;
                }
            }
            out[row_out + x] = (sum / 273) as u8;
        }
    }
    out
}

/// 3x3 Sobel edge magnitude detector.
#[wasm_bindgen]
pub fn sobel_edges(gray: &[u8], w: u32, h: u32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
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

/// Otsu's automatic threshold with optional relaxed bias and polarity inversion.
#[wasm_bindgen]
pub fn otsu_threshold(gray: &[u8], relaxed: bool, invert: bool) -> Vec<u8> {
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

fn dilate_3x3(bw: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    for y in 1..(h - 1) {
        let row_p = (y - 1) * w;
        let row_c = y * w;
        let row_n = (y + 1) * w;
        for x in 1..(w - 1) {
            if bw[row_c + x] != 0
                || bw[row_c + x - 1] != 0
                || bw[row_c + x + 1] != 0
                || bw[row_p + x] != 0
                || bw[row_n + x] != 0
                || bw[row_p + x - 1] != 0
                || bw[row_p + x + 1] != 0
                || bw[row_n + x - 1] != 0
                || bw[row_n + x + 1] != 0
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
            if bw[row_c + x] != 0
                && bw[row_c + x - 1] != 0
                && bw[row_c + x + 1] != 0
                && bw[row_p + x] != 0
                && bw[row_n + x] != 0
            {
                out[row_c + x] = 255;
            }
        }
    }
    out
}

/// Combined morphological close (dilate -> erode) followed by open (erode -> dilate).
#[wasm_bindgen]
pub fn morph_close_open(bw: &[u8], w: u32, h: u32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    if bw.len() < w * h || w < 3 || h < 3 {
        return bw.to_vec();
    }
    let closed = erode_cross(&dilate_3x3(bw, w, h), w, h);
    dilate_3x3(&erode_cross(&closed, w, h), w, h)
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
    let mut dst = vec![0u8; ow * oh * 4];
    if sw < 2 || sh < 2 || ow == 0 || oh == 0 || src.len() < sw * sh * 4 {
        return dst;
    }

    let max_x = (sw - 1) as f32;
    let max_y = (sh - 1) as f32;
    let inv_oh = 1.0 / (oh as f32);
    let inv_ow = 1.0 / (ow as f32);

    for dy in 0..oh {
        let t = (dy as f32) * inv_oh;
        let lx = tl_x + (bl_x - tl_x) * t;
        let ly = tl_y + (bl_y - tl_y) * t;
        let rx = tr_x + (br_x - tr_x) * t;
        let ry = tr_y + (br_y - tr_y) * t;

        let dst_row = dy * ow * 4;
        for dx in 0..ow {
            let s = (dx as f32) * inv_ow;
            let sx = lx + (rx - lx) * s;
            let sy = ly + (ry - ly) * s;

            if sx >= 0.0 && sx < max_x && sy >= 0.0 && sy < max_y {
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
    fn test_grayscale_and_blur() {
        let rgba = vec![255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255];
        let g = to_grayscale_rgba(&rgba);
        assert_eq!(g.len(), 3);
        assert_eq!(g[0], 76);
        assert_eq!(g[1], 149);
        assert_eq!(g[2], 29);

        let img = vec![100u8; 10 * 10];
        let blurred = gaussian_blur5(&img, 10, 10);
        assert_eq!(blurred[5 * 10 + 5], 100);
    }

    #[test]
    fn test_otsu_and_morph() {
        let mut gray = vec![20u8; 20 * 20];
        for y in 5..15 {
            for x in 5..15 {
                gray[y * 20 + x] = 230;
            }
        }
        let bw = otsu_threshold(&gray, false, true);
        assert_eq!(bw[10 * 20 + 10], 255);
        assert_eq!(bw[0], 0);
        let morphed = morph_close_open(&bw, 20, 20);
        assert_eq!(morphed[10 * 20 + 10], 255);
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
