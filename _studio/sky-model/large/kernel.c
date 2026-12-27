// Small, standalone WebAssembly SIMD kernels for autoregressive browser playback.
// No allocator, syscalls, globals or runtime. The caller supplies a fixed arena.
#include <stdint.h>
#include <wasm_simd128.h>
#define FN(name) __attribute__((export_name(#name)))
#define V v128_t

// 64 consecutive weights per group, scale first, then eight lanes of
// four signed nibbles twice. Accumulate int16 products in int32 lanes.
static inline V dot32(V packed, const int16_t *x) {
    V s0 = wasm_i16x8_shr(wasm_i16x8_shl(packed, 12), 12);
    V s1 = wasm_i16x8_shr(wasm_i16x8_shl(packed, 8), 12);
    V s2 = wasm_i16x8_shr(wasm_i16x8_shl(packed, 4), 12);
    V s3 = wasm_i16x8_shr(packed, 12);
    V a = wasm_i32x4_dot_i16x8(s0, wasm_v128_load(x));
    V b = wasm_i32x4_dot_i16x8(s1, wasm_v128_load(x + 8));
    V c = wasm_i32x4_dot_i16x8(s2, wasm_v128_load(x + 16));
    V d = wasm_i32x4_dot_i16x8(s3, wasm_v128_load(x + 24));
    return wasm_i32x4_add(wasm_i32x4_add(a, b), wasm_i32x4_add(c, d));
}
static inline float sum4(V v) {
    v = wasm_f32x4_add(v, wasm_i32x4_shuffle(v, v, 2, 3, 0, 1));
    return wasm_f32x4_extract_lane(v, 0) + wasm_f32x4_extract_lane(v, 1);
}
static inline float absmax(const float *x, int n) {
    V a = wasm_f32x4_splat(1e-20f);
    for (int j = 0; j < n; j += 4)
        a = wasm_f32x4_max(a, wasm_f32x4_abs(wasm_v128_load(x + j)));
    a = wasm_f32x4_max(a, wasm_i32x4_shuffle(a, a, 2, 3, 0, 1));
    float x0 = wasm_f32x4_extract_lane(a, 0), x1 = wasm_f32x4_extract_lane(a, 1);
    return x0 > x1 ? x0 : x1;
}
FN(mat) void mat(float *out, const uint8_t *w, const float *x, int r, int n) {
    int16_t q[4096];
    float scale = absmax(x, n) / 32767.f;
    for (int j = 0; j < n; j++)
        q[j] = (int)__builtin_nearbyintf(x[j] / scale);
    for (int row = 0; row < r; row++) {
        V acc = wasm_f32x4_splat(0);
        for (int j = 0; j < n; j += 64, w += 36) {
            V a = dot32(wasm_v128_load(w + 4), q + j);
            V b = dot32(wasm_v128_load(w + 20), q + j + 32);
            V product = wasm_f32x4_convert_i32x4(wasm_i32x4_add(a, b));
            acc = wasm_f32x4_add(acc, wasm_f32x4_mul(product, wasm_v128_load32_splat(w)));
        }
        out[row] = sum4(acc) * scale;
    }
}

// Cache one scale per 64-dimensional key or value. Leave room for a
// speculative reply after the live context without evicting a real note.
enum { WINDOW = 2048, SLOTS = 2064, HEADS = 18, DIM = 64, WIDTH = HEADS * DIM };
typedef struct {
    float ks, vs;
    int8_t key[DIM], value[DIM];
} Pair;
FN(stride) int stride(void) {
    return SLOTS * HEADS * sizeof(Pair);
}
FN(clear) void clear(Pair *cache, int n) {
    n = (n + 1) & ~1;
    for (int h = 0; h < 28 * HEADS; h++) {
        uint8_t *p = (uint8_t *)(cache + h * SLOTS);
        for (int i = 0; i < n * (int)sizeof(Pair); i += 16)
            wasm_v128_store(p + i, wasm_i8x16_splat(0));
    }
}
static inline float store8(int8_t *dst, const float *x) {
    float s = absmax(x, DIM) / 127.f;
    for (int i = 0; i < DIM; i++)
        dst[i] = (int)__builtin_nearbyintf(x[i] / s);
    return s;
}
static inline void rotate(float *x, const float *weight, const float *rot) {
    V sum = wasm_f32x4_splat(0);
    for (int i = 0; i < DIM; i += 4) {
        V z = wasm_v128_load(x + i);
        sum = wasm_f32x4_add(sum, wasm_f32x4_mul(z, z));
    }
    float g = 1.f / __builtin_sqrtf(sum4(sum) / DIM + 1e-6f);
    for (int i = 0; i < DIM / 2; i++) {
        float a = x[i] * g * weight[i], b = x[i + 32] * g * weight[i + 32];
        x[i] = a * rot[i] - b * rot[i + 32];
        x[i + 32] = b * rot[i] + a * rot[i + 32];
    }
}
static inline int dot64(const int16_t *q, const int8_t *k) {
    V a = wasm_i32x4_splat(0), b = a;
    for (int i = 0; i < DIM; i += 16) {
        V v = wasm_v128_load(k + i);
        a = wasm_i32x4_add(
            a, wasm_i32x4_dot_i16x8(wasm_v128_load(q + i), wasm_i16x8_extend_low_i8x16(v)));
        b = wasm_i32x4_add(
            b, wasm_i32x4_dot_i16x8(wasm_v128_load(q + i + 8), wasm_i16x8_extend_high_i8x16(v)));
    }
    a = wasm_i32x4_add(a, b);
    a = wasm_i32x4_add(a, wasm_i32x4_shuffle(a, a, 2, 3, 0, 1));
    return wasm_i32x4_extract_lane(a, 0) + wasm_i32x4_extract_lane(a, 1);
}
// exp(x) for softmax after max subtraction. Reduce to ±log(2)/2.
static inline float probability(float x) {
    if (x < -24.f)
        return 0;
    float k = __builtin_nearbyintf(x * 1.44269504f);
    union {
        uint32_t u;
        float f;
    } power = {.u = (uint32_t)((int)k + 127) << 23};
    float t = x - k * .69314718f;
    return power.f *
           (1 + t * (1 + t * (.5f + t * (.166666667f + t * (.041666667f + t * .008333333f)))));
}
FN(attend)
void attend(float *out, float *qkv, const float *qw, const float *kw, const float *rot, Pair *cache,
            int pos, int count) {
    float scores[WINDOW];
    int16_t query[DIM];
    int first = (pos - count + 1) % SLOTS;
    for (int h = 0; h < HEADS; h++, cache += SLOTS, out += DIM, qkv += DIM) {
        Pair *head = cache + pos % SLOTS;
        rotate(qkv, qw, rot);
        rotate(qkv + WIDTH, kw, rot);
        head->ks = store8(head->key, qkv + WIDTH);
        head->vs = store8(head->value, qkv + 2 * WIDTH);
        float qs = absmax(qkv, DIM) / 32767.f;
        for (int i = 0; i < DIM; i++)
            query[i] = (int)__builtin_nearbyintf(qkv[i] / qs);
        float mx = -1e30f;
        for (int t = 0, slot = first; t < count; t++, slot++) {
            if (slot == SLOTS)
                slot = 0;
            Pair *p = cache + slot;
            float s = dot64(query, p->key) * p->ks * (qs / 8);
            scores[t] = s;
            if (s > mx)
                mx = s;
        }
        float sum = 0;
        for (int j = 0; j < DIM; j += 4)
            wasm_v128_store(out + j, wasm_f32x4_splat(0));
        for (int t = 0, slot = first; t < count; t++, slot++) {
            if (slot == SLOTS)
                slot = 0;
            Pair *p = cache + slot;
            float prob = probability(scores[t] - mx);
            sum += prob;
            float amp = prob * p->vs;
            for (int j = 0; j < DIM; j++)
                out[j] += amp * p->value[j];
        }
        float g = 1 / sum;
        for (int j = 0; j < DIM; j++)
            out[j] *= g;
    }
}
