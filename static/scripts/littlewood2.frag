#version 300 es
precision highp float;

uniform bool preview;
out vec4 fragColor;

void main() {
    // With a quarter of the samples, double the area and opacity per point.
    vec2 d = gl_PointCoord * 2.0 - 1.0;
    float alpha = (preview ? 0.28 : 0.14) * max(0.0, 1.0 - dot(d, d));
    // The color pass uses the accumulated coverage in the red channel.
    fragColor = vec4(alpha);
}
