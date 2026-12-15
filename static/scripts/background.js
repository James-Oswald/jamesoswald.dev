(() => {
    const content = document.querySelector(".content");

    function isDesktopEnvironment() {
        const userAgent = navigator.userAgent || "";
        const reportsMobile = navigator.userAgentData
            ? navigator.userAgentData.mobile
            : /Android|iPhone|iPad|iPod|IEMobile|Opera Mini/i.test(userAgent);
        const isTouchOnlyIPad = /Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1;
        const hasDesktopViewport = window.matchMedia("(min-width: 769px)").matches;
        const hasDesktopPointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

        return !reportsMobile && !isTouchOnlyIPad && hasDesktopViewport && hasDesktopPointer;
    }

    function createHardwareAcceleratedContext(canvas) {
        const context = canvas.getContext("webgl2", {
            antialias: false,
            failIfMajorPerformanceCaveat: true,
            powerPreference: "high-performance"
        });

        if (!context) {
            return null;
        }

        const rendererInfo = context.getExtension("WEBGL_debug_renderer_info");
        if (!rendererInfo) {
            return context;
        }

        const renderer = String(
            context.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL) || ""
        );
        const usesSoftwareRenderer = /swiftshader|llvmpipe|softpipe|software rasterizer|lavapipe|microsoft basic render|angle.*warp/i.test(renderer);

        if (usesSoftwareRenderer) {
            const loseContext = context.getExtension("WEBGL_lose_context");
            if (loseContext) {
                loseContext.loseContext();
            }
            return null;
        }

        return context;
    }

    if (!content || !isDesktopEnvironment()) {
        return;
    }

    // Only positive weights enter the picker.
    const shaders = [
        { name: "mandelbrot", weight: 1, label: "Mandelbrot Set", article: "Mandelbrot_set" },
        { name: "mandelbulb", weight: 0, orbit: true, label: "Mandelbulb", article: "Mandelbulb" },
        { name: "static", weight: 0, label: "TV Static", article: "Noise_(video)" },
        { name: "littlewood", weight: 0, label: "Littlewood Fractal", article: "Littlewood_polynomial" },
        { name: "littlewood2", weight: 1, plotRoots: true, label: "Littlewood Fractal", article: "Littlewood_polynomial" }
    ].filter(shader => shader.weight > 0);
    if (!shaders.length) return;

    const canvas = document.createElement("canvas");
    canvas.id = "backgroundCanvas";
    canvas.setAttribute("aria-hidden", "true");

    const gl = createHardwareAcceleratedContext(canvas);
    if (!gl) {
        return;
    }

    function pickInitialShader() {
        const total = shaders.reduce((sum, shader) => sum + shader.weight, 0);
        let roll = Math.random() * total;
        for (const shader of shaders) {
            roll -= shader.weight;
            if (roll < 0) return shader;
        }
        return shaders[shaders.length - 1];
    }

    const controls = content.querySelector(".shader-controls");
    const backgroundName = controls.querySelector(".background-name");
    const arrows = controls.querySelectorAll(".shader-picker button");
    const profileButton = controls.querySelector('[aria-controls="homepage-profile"]');
    let requestedShader;
    let activeShader;
    let frame = null;
    let refineTimer = null;

    function stepShader(event) {
        const step = Number(event.currentTarget.dataset.step);
        const index = shaders.indexOf(requestedShader);
        selectShader(shaders[(index + step + shaders.length) % shaders.length]);
    }

    function updateArrows() {
        for (const arrow of arrows) {
            arrow.disabled = shaders.length < 2;
        }
    }

    function toggleProfile() {
        const hidden = content.classList.toggle("profile-hidden");
        profileButton.setAttribute("aria-expanded", String(!hidden));
        profileButton.querySelector("span").textContent = hidden ? "Show James" : "Hide James";
        profileButton.querySelector("i").className = hidden ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
    }

    function requestDraw() {
        if (frame === null) {
            frame = window.requestAnimationFrame(drawBackground);
        }
    }

    content.appendChild(canvas);

    function disableBackground(error) {
        requestedShader = null;
        canvas.removeEventListener("webglcontextlost", disableBackground);
        window.cancelAnimationFrame(frame);
        window.clearTimeout(refineTimer);
        window.removeEventListener("resize", resizeHandler);
        content.removeEventListener("mousemove", mouseMoveHandler);
        observer.disconnect();
        profileButton.removeEventListener("click", toggleProfile);
        for (const arrow of arrows) arrow.removeEventListener("click", stepShader);
        controls.hidden = true;
        content.classList.remove("background-canvas-enabled", "profile-hidden");
        canvas.remove();

        if (!gl.isContextLost()) {
            gl.getExtension("WEBGL_lose_context")?.loseContext();
        }

        console.warn("WebGL background disabled.", error);
    }

    function resizeHandler() {
        const width = content.offsetWidth;
        const height = content.offsetHeight;
        let ratio = uniforms.preview ? window.devicePixelRatio : 1;
        if (activeShader.orbit && refineTimer !== null) {
            // Limit the number of rays during motion. Refine at native resolution.
            ratio = Math.min(ratio, 720 / Math.min(width, height));
        }
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.style.top = `${content.offsetTop}px`;
        gl.viewport(0, 0, canvas.width, canvas.height);
        if (activeShader.plotRoots) {
            gl.bindTexture(gl.TEXTURE_2D, density.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, canvas.width, canvas.height,
                0, gl.RED, gl.UNSIGNED_BYTE, null);
            gl.bindTexture(gl.TEXTURE_2D, null);
        }
        requestDraw();
    }

    // Keep the pointer relative to the canvas across resizes and pixel ratios.
    let mouseX = null;
    let mouseY = 0;
    function mouseMoveHandler(event) {
        if (controls.contains(event.target)) return;
        const rect = canvas.getBoundingClientRect();
        mouseX = (event.clientX - rect.left) / rect.width;
        mouseY = (event.clientY - rect.top) / rect.height;
        if (uniforms.preview) {
            const starting = refineTimer === null;
            window.clearTimeout(refineTimer);
            refineTimer = window.setTimeout(() => {
                refineTimer = null;
                if (activeShader.orbit) resizeHandler();
                else requestDraw();
            }, 100);
            if (starting && activeShader.orbit) return resizeHandler();
        }
        requestDraw();
    }

    const observer = new MutationObserver(requestDraw);

    // Utility shader creation function sourced from MDN's WebGLShader documentation.
    function createShader(sourceCode, type) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, sourceCode);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const info = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(`Could not compile WebGL shader.\n\n${info}`);
        }
        return shader;
    }

    async function loadSource(file) {
        const response = await fetch(`scripts/${file}`);
        if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status})`);
        return response.text();
    }

    async function loadProgram(name) {
        const [vertex, fragment] = await Promise.all([
            loadSource(`${name}.vert`),
            loadSource(`${name}.frag`)
        ]);
        const program = gl.createProgram();
        try {
            for (const [source, type] of [[vertex, gl.VERTEX_SHADER], [fragment, gl.FRAGMENT_SHADER]]) {
                const shader = createShader(source, type);
                gl.attachShader(program, shader);
                gl.deleteShader(shader);
            }
            gl.bindAttribLocation(program, 0, "position");
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                throw new Error(`Could not link ${name}: ${gl.getProgramInfoLog(program)}`);
            }
            return program;
        } catch (error) {
            gl.deleteProgram(program);
            throw error;
        }
    }

    // Store point coverage once. The color pass reads both the fine detail
    // and a local average of the same points from a coarser mip level.
    function createDensityPass(program) {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { program, texture, framebuffer, darkmode: gl.getUniformLocation(program, "darkmode") };
    }

    let density;
    let uniforms;
    let quadBuffer;

    function drawRoots(darkmode) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, density.framebuffer);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        // One seed per sign pattern in motion, four at rest. Each
        // seed draws a root and its reciprocal at full canvas resolution.
        const preview = refineTimer !== null;
        const patterns = 1 << 19;
        gl.drawArrays(gl.POINTS, 0, 2 * patterns * (preview ? 1 : 4));

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.BLEND);
        gl.bindTexture(gl.TEXTURE_2D, density.texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.useProgram(density.program);
        gl.uniform1i(density.darkmode, darkmode);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, null);
    }

    function drawBackground(time) {
        frame = null;
        const darkmode = +document.body.classList.contains("colorscheme-dark");
        const x = mouseX ?? (uniforms.preview ? -1 : 0);
        gl.useProgram(activeShader.program);
        gl.uniform1i(uniforms.preview, +(refineTimer !== null));
        gl.uniform2f(uniforms.mouse, x * canvas.width, mouseY * canvas.height);
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        if (activeShader.plotRoots) {
            drawRoots(darkmode);
        } else {
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1i(uniforms.darkmode, darkmode);
            gl.uniform1f(uniforms.time, time);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            if (uniforms.time) requestDraw();
        }
    }

    function setupPrograms([program, colorProgram]) {
        activeShader.program = program;
        uniforms = {
            mouse: gl.getUniformLocation(program, "mouse"),
            darkmode: gl.getUniformLocation(program, "darkmode"),
            resolution: gl.getUniformLocation(program, "resolution"),
            preview: gl.getUniformLocation(program, "preview"),
            time: gl.getUniformLocation(program, "time")
        };

        if (activeShader.plotRoots) {
            gl.disableVertexAttribArray(0);
            density ??= createDensityPass(colorProgram);
        } else {
            if (!quadBuffer) {
                const fullscreenQuad = [
                    1.0, 1.0, -1.0, 1.0, -1.0, -1.0,
                    -1.0, -1.0, 1.0, -1.0, 1.0, 1.0
                ];
                quadBuffer = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fullscreenQuad), gl.STATIC_DRAW);
                gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            }
            gl.enableVertexAttribArray(0);
        }
    }

    async function selectShader(shader) {
        requestedShader = shader;
        if (shader === activeShader) return;

        let programs;
        try {
            // Cache each program on first use. A slow fetch must not undo a later click.
            shader.loading ??= Promise.all([
                loadProgram(shader.name),
                shader.plotRoots ? loadProgram("littlewood-color") : null
            ]);
            programs = await shader.loading;
        } catch (error) {
            if (shader !== requestedShader) return;
            shaders.splice(shaders.indexOf(shader), 1);
            if (!shaders.length) return disableBackground(error);
            console.warn(`Skipping ${shader.label}.`, error);
            updateArrows();
            return selectShader(activeShader ?? pickInitialShader());
        }
        if (shader !== requestedShader || shader === activeShader || gl.isContextLost()) return;

        window.clearTimeout(refineTimer);
        refineTimer = null;
        activeShader = shader;
        setupPrograms(programs);
        canvas.classList.toggle("littlewood", !!shader.plotRoots);
        canvas.classList.toggle("mandelbulb", !!shader.orbit);
        backgroundName.href = `https://en.wikipedia.org/wiki/${shader.article}`;
        backgroundName.textContent = shader.label;
        content.classList.add("background-canvas-enabled");
        controls.hidden = false;
        resizeHandler();
    }

    canvas.addEventListener("webglcontextlost", disableBackground, { once: true });
    profileButton.addEventListener("click", toggleProfile);
    for (const arrow of arrows) arrow.addEventListener("click", stepShader);
    updateArrows();
    const initial = new URLSearchParams(location.search).get("background");
    selectShader(shaders.find(shader => shader.name === initial) ?? pickInitialShader()).then(() => {
        if (!activeShader) return;
        window.addEventListener("resize", resizeHandler);
        content.addEventListener("mousemove", mouseMoveHandler);
        observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    });
})();
