#version 300 es
precision highp float;

in vec3 eye;
in vec3 direction;
in vec3 light;
in vec3 rim;

uniform vec2 resolution;
uniform bool preview;
uniform int darkmode;
out vec4 fragColor;

// Triple angle doubling gives cos(8a), sin(8a) without inverse trig.
vec2 timesEight(vec2 cs) {
    for (int i = 0; i < 3; i++) {
        cs = vec2(cs.x * cs.x - cs.y * cs.y, 2.0 * cs.x * cs.y);
    }
    return cs;
}

// Power-eight Mandelbulb distance estimate and minimum orbit radius.
vec2 bulb(vec3 p) {
    vec3 z = p;
    float dr = 1.0;
    float r2 = dot(z, z);
    float trap = r2;
    for (int i = 0; i < 10; i++) {
        if (r2 > 4.0) break;
        float r = sqrt(max(r2, 1e-20));
        float xy = length(z.xy);
        vec2 polar = timesEight(vec2(z.z, xy) / r);
        vec2 azimuth = timesEight(z.xy / max(xy, 1e-10));
        float r4 = r2 * r2;
        dr = 8.0 * r4 * r2 * r * dr + 1.0;
        z = p + r4 * r4 * vec3(azimuth * polar.y, polar.x);
        r2 = dot(z, z);
        trap = min(trap, r2);
    }
    float d = 0.25 * log(max(r2, 1.0)) * sqrt(r2) / dr;
    return vec2(d, sqrt(trap));
}

vec3 normalAt(vec3 p, float h) {
    vec2 k = vec2(1.0, -1.0);
    vec3 n = k.xyy * bulb(p + k.xyy * h).x
           + k.yyx * bulb(p + k.yyx * h).x
           + k.yxy * bulb(p + k.yxy * h).x
           + k.xxx * bulb(p + k.xxx * h).x;
    return n * inversesqrt(max(dot(n, n), 1e-20));
}

float shadow(vec3 p, float h) {
    float shade = 1.0;
    float t = 3.0 * h;
    for (int i = 0; i < 24; i++) {
        float d = bulb(p + t * light).x;
        shade = min(shade, 12.0 * d / t);
        if (shade < 0.02 || t > 0.8 || (preview && i >= 13)) break;
        t += max(d, 2.0 * h);
    }
    return shade;
}

void main() {
    vec3 ray = normalize(direction);
    // The bulb fits in a sphere of radius 2^(1/7). Skip empty rays.
    float center = -dot(ray, eye);
    float chord2 = center * center - dot(eye, eye) + 1.23;
    if (chord2 <= 0.0) discard;
    float halfChord = sqrt(chord2);
    float t = center - halfChord;
    float pixel = 1.0 / min(resolution.x, resolution.y);
    float h = (preview ? 0.97 : 0.65) * pixel;

    for (int i = 0; i < 128; i++) {
        vec3 p = eye + t * ray;
        vec2 samplePoint = bulb(p);
        if (samplePoint.x < h) {
            vec3 n = normalAt(p, h);
            float diffuse = max(0.0, dot(n, light));
            float visibility = shadow(p + 2.0 * h * n, h);
            float ao = exp(-0.015 * float(i));
            float edge = pow(1.0 - clamp(dot(n, -ray), 0.0, 1.0), 3.0);
            float specular = pow(max(dot(n, normalize(light - ray)), 0.0), 32.0);
            vec3 stone = mix(vec3(0.15, 0.56, 0.74), vec3(0.95, 0.87, 0.71),
                             smoothstep(0.60, 1.06, samplePoint.y));
            vec3 color = stone * (0.33 * ao + 0.78 * diffuse * visibility);
            color += vec3(0.34, 0.7, 0.96) * max(dot(n, rim), 0.0) * (0.4 + edge) * ao;
            color += 0.18 * specular * visibility;
            if (darkmode == 0) color = 0.83 * color + 0.16;
            fragColor = vec4(color, 1.0);
            return;
        }
        t += samplePoint.x;
        if (t > center + halfChord || (preview && i >= 64)) break;
    }
    discard;
}
