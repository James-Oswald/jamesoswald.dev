#version 300 es
precision highp float;
precision highp int;

uniform vec2 resolution;
uniform vec2 mouse;
uniform bool preview;

const int degree = 19;

vec2 multiply(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

// Deterministic starting points near the unit circle. The low 19 bits of
// the index select the signs. Higher bits give the same polynomial more starts.
vec2 initialPoint(int index) {
    uint hash = uint(index) * 2654435761u;
    hash ^= hash >> 16;
    hash *= 2246822519u;
    float angle = float(hash) * (6.28318530718 / 4294967296.0);
    float radius = 0.83 + 0.19 * float(hash & 255u) / 255.0;
    return radius * vec2(cos(angle), sin(angle));
}

bool findRoot(int signs, vec2 c, inout vec2 z) {
    for (int i = 0; i < 9; i++) {
        // Horner's rule for P(z) = c + sum(±z^k) and P'(z) in one pass.
        vec2 p = vec2(0.0);
        vec2 derivative = vec2(0.0);
        for (int k = 0; k < degree; k++) {
            derivative = multiply(derivative, z) + p;
            p = multiply(p, z);
            p.x += 1.0 - 2.0 * float((signs >> k) & 1);
        }
        derivative = multiply(derivative, z) + p;
        p = multiply(p, z) + c;

        // Complex Newton step. Only plot converged roots in the unit disk.
        float slope2 = dot(derivative, derivative);
        if (slope2 < 1e-12) return false;
        vec2 delta = multiply(p, vec2(derivative.x, -derivative.y)) / slope2;
        z -= delta;
        float r2 = dot(z, z);
        if (r2 > 2.25) return false;
        if (dot(delta, delta) < 1e-8) return r2 > 1e-10 && r2 <= 1.0;
    }
    return false;
}

void main() {
    // Match the pointer to the plotted plane, with positive imaginary up.
    // Before the first mouse move, c = 1 gives ordinary Littlewood polynomials.
    float scale = min(resolution.x / 4.2, resolution.y / 2.05);
    vec2 c = (mouse - 0.5 * resolution) * vec2(1.0, -1.0) / scale;
    if (mouse.x < 0.0) c = vec2(1.0, 0.0);

    int index = gl_VertexID >> 1;
    vec2 z = initialPoint(index);
    if (!findRoot(index, c, z)) {
        gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
        return;
    }

    // Reversing the coefficients gives the reciprocal roots outside the disk.
    if ((gl_VertexID & 1) != 0) z = vec2(z.x, -z.y) / dot(z, z);
    gl_Position = vec4(z * (2.0 * scale) / resolution, 0.0, 1.0);
    gl_PointSize = max(1.0, scale * (preview ? 0.0061 : 0.0043));
}
