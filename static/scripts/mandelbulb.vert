#version 300 es
in vec2 position;
uniform vec2 resolution;
uniform vec2 mouse;

out vec3 eye;
out vec3 direction;
out vec3 light;
out vec3 rim;

void main() {
    // Orbit the bulb, keeping the lighting fixed relative to the camera.
    vec2 pointer = mouse.x < 0.0 ? vec2(0.5, 0.04) : mouse / resolution;
    float yaw = 6.2831853 * (pointer.x - 0.5);
    float pitch = 3.14159265 * (0.5 - pointer.y);
    vec3 back = vec3(cos(yaw) * cos(pitch), sin(yaw) * cos(pitch), sin(pitch));
    vec3 right = vec3(-sin(yaw), cos(yaw), 0.0);
    vec3 up = cross(back, right);

    vec2 screen = position * resolution / min(resolution.x, resolution.y);
    eye = 3.3 * back;
    direction = screen.x * right + screen.y * up - 2.75 * back;
    light = normalize(-0.8 * right + up + 0.8 * back);
    rim = normalize(right + 0.3 * up - 0.6 * back);
    gl_Position = vec4(position, 0.0, 1.0);
}
