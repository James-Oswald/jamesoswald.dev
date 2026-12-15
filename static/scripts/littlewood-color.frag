#version 300 es
precision highp float;

uniform highp sampler2D coverage;
uniform int darkmode;
out vec4 fragColor;

void main() {
    // Preserve individual point edges. Only the color uses nearby coverage.
    float alpha = texelFetch(coverage, ivec2(gl_FragCoord.xy), 0).r;
    if (alpha == 0.0) {
        fragColor = vec4(0.0);
        return;
    }

    // Each mip level averages twice the width. Keep the neighborhood
    // proportional to the fractal even on high-DPI displays.
    vec2 size = vec2(textureSize(coverage, 0));
    float scale = min(size.x / 4.2, size.y / 2.05);
    float level = log2(max(2.0, scale * 0.024));
    float density = textureLod(coverage, gl_FragCoord.xy / size, level).r;

    bool dark = darkmode == 1;
    vec3 sparse = dark ? vec3(0.95, 0.97, 1.00) : vec3(0.04, 0.05, 0.08);
    vec3 middle = dark ? vec3(0.65, 0.77, 1.00) : vec3(0.12, 0.20, 0.40);
    vec3 dense  = dark ? vec3(0.50, 0.98, 0.93) : vec3(0.00, 0.36, 0.39);
    vec3 color = mix(sparse, middle, smoothstep(0.17, 0.58, density));
    color = mix(color, dense, smoothstep(0.58, 0.90, density));
    fragColor = vec4(color * alpha, alpha);
}
