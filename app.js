import { Icarus } from "./vendor/iverilog-wasm/dist/browser.js";

const examples = {
  counter: {
    name: "4-bit Counter",
    top: "tb",
    flags: "-g2012",
    dut: `module counter (
  input  logic clk,
  input  logic rst_n,
  input  logic en,
  output logic [3:0] q
);
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) q <= '0;
    else if (en) q <= q + 1'b1;
  end
endmodule
`,
    tb: "`timescale 1ns/1ps\n\nmodule tb;\n  logic clk = 0;\n  logic rst_n = 0;\n  logic en = 0;\n  logic [3:0] q;\n\n  counter u_dut(\n    .clk(clk), .rst_n(rst_n), .en(en), .q(q)\n  );\n\n  always #5 clk = ~clk;\n\n  initial begin\n    $dumpfile(\"wave.vcd\");\n    $dumpvars(0, tb);\n\n    repeat (2) @(posedge clk);\n    rst_n = 1;\n\n    repeat (2) @(posedge clk);\n    en = 1;\n\n    repeat (12) begin\n      @(posedge clk);\n      $display(\"t=%0t q=%0d (0x%0h)\", $time, q, q);\n    end\n\n    en = 0;\n    repeat (3) @(posedge clk);\n\n    $finish;\n  end\nendmodule\n",
  },
  uartTx: {
    name: "UART TX (8N1)",
    top: "tb",
    flags: "-g2012",
    dut: `module uart_tx #(
  parameter int CLK_DIV = 8
) (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       start,
  input  logic [7:0] data,
  output logic       tx,
  output logic       busy
);
  logic [3:0] bit_idx;
  logic [7:0] shift;
  logic [$clog2(CLK_DIV)-1:0] div_cnt;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      tx <= 1'b1;
      busy <= 1'b0;
      bit_idx <= '0;
      shift <= '0;
      div_cnt <= '0;
    end else begin
      if (!busy) begin
        tx <= 1'b1;
        div_cnt <= '0;
        if (start) begin
          busy <= 1'b1;
          shift <= data;
          bit_idx <= 0;
          tx <= 1'b0;
        end
      end else begin
        if (div_cnt == CLK_DIV - 1) begin
          div_cnt <= '0;
          if (bit_idx < 8) begin
            tx <= shift[0];
            shift <= {1'b0, shift[7:1]};
            bit_idx <= bit_idx + 1'b1;
          end else if (bit_idx == 8) begin
            tx <= 1'b1;
            bit_idx <= bit_idx + 1'b1;
          end else begin
            busy <= 1'b0;
            tx <= 1'b1;
          end
        end else begin
          div_cnt <= div_cnt + 1'b1;
        end
      end
    end
  end
endmodule
`,
    tb: "`timescale 1ns/1ps\n\nmodule tb;\n  logic clk = 0;\n  logic rst_n = 0;\n  logic start = 0;\n  logic [7:0] data = 8'h00;\n  logic tx;\n  logic busy;\n\n  uart_tx #(.CLK_DIV(4)) u_dut (\n    .clk(clk), .rst_n(rst_n), .start(start), .data(data), .tx(tx), .busy(busy)\n  );\n\n  always #5 clk = ~clk;\n\n  task send_byte(input logic [7:0] d);\n    begin\n      @(posedge clk);\n      while (busy) @(posedge clk);\n      data <= d;\n      start <= 1'b1;\n      @(posedge clk);\n      start <= 1'b0;\n      $display(\"t=%0t send=0x%0h\", $time, d);\n    end\n  endtask\n\n  initial begin\n    $dumpfile(\"wave.vcd\");\n    $dumpvars(0, tb);\n\n    repeat (2) @(posedge clk);\n    rst_n <= 1'b1;\n\n    send_byte(8'h55);\n    send_byte(8'hA3);\n\n    repeat (120) @(posedge clk);\n    $finish;\n  end\nendmodule\n",
  },
  fsm: {
    name: "Traffic-light FSM",
    top: "tb",
    flags: "-g2012",
    dut: `module traffic_fsm (
  input  logic clk,
  input  logic rst_n,
  output logic [1:0] state
);
  localparam logic [1:0] RED = 2'd0, GREEN = 2'd1, YELLOW = 2'd2;
  logic [3:0] cnt;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state <= RED;
      cnt <= 0;
    end else begin
      cnt <= cnt + 1'b1;
      case (state)
        RED:    if (cnt == 3) begin state <= GREEN;  cnt <= 0; end
        GREEN:  if (cnt == 5) begin state <= YELLOW; cnt <= 0; end
        YELLOW: if (cnt == 1) begin state <= RED;    cnt <= 0; end
        default: begin state <= RED; cnt <= 0; end
      endcase
    end
  end
endmodule
`,
    tb: "`timescale 1ns/1ps\n\nmodule tb;\n  logic clk = 0;\n  logic rst_n = 0;\n  logic [1:0] state;\n\n  traffic_fsm u_dut(\n    .clk(clk), .rst_n(rst_n), .state(state)\n  );\n\n  always #10 clk = ~clk;\n\n  function string state_name(input logic [1:0] s);\n    case (s)\n      2'd0: state_name = \"RED\";\n      2'd1: state_name = \"GREEN\";\n      2'd2: state_name = \"YELLOW\";\n      default: state_name = \"UNK\";\n    endcase\n  endfunction\n\n  initial begin\n    $dumpfile(\"wave.vcd\");\n    $dumpvars(0, tb);\n\n    repeat (2) @(posedge clk);\n    rst_n = 1;\n\n    repeat (20) begin\n      @(posedge clk);\n      $display(\"t=%0t state=%s (%0d)\", $time, state_name(state), state);\n    end\n    $finish;\n  end\nendmodule\n",
  },
};

const ui = {
  exampleSelect: document.querySelector("#exampleSelect"),
  topModule: document.querySelector("#topModule"),
  flags: document.querySelector("#flags"),
  plusargs: document.querySelector("#plusargs"),
  timeoutMs: document.querySelector("#timeoutMs"),
  runBtn: document.querySelector("#runBtn"),
  saveBtn: document.querySelector("#saveBtn"),
  loadProjectInput: document.querySelector("#loadProjectInput"),
  downloadVcdBtn: document.querySelector("#downloadVcdBtn"),
  dutEditor: document.querySelector("#dutEditor"),
  tbEditor: document.querySelector("#tbEditor"),
  statusLine: document.querySelector("#statusLine"),
  compileOutput: document.querySelector("#compileOutput"),
  simOutput: document.querySelector("#simOutput"),
  waveSummary: document.querySelector("#waveSummary"),
  waveContainer: document.querySelector("#waveContainer"),
};

let icarusInstance = null;
let currentVcdText = "";

function setStatus(text, level = "default") {
  ui.statusLine.textContent = text;
  ui.statusLine.className = "status";
  if (level !== "default") {
    ui.statusLine.classList.add(level);
  }
}

function splitArgs(s) {
  return s
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function showOutputs(result) {
  const c = result.compile;
  const compileLines = [
    `exitCode=${c.exitCode}`,
    c.stdout ? `\n[stdout]\n${c.stdout}` : "",
    c.stderr ? `\n[stderr]\n${c.stderr}` : "",
  ].filter(Boolean);
  ui.compileOutput.textContent = compileLines.join("\n");

  if (!result.sim) {
    ui.simOutput.textContent = "模擬未執行（通常為編譯失敗）。";
    return;
  }

  const s = result.sim;
  const simLines = [
    `exitCode=${s.exitCode}${s.timedOut ? " (timed out)" : ""}`,
    s.stdout ? `\n[stdout]\n${s.stdout}` : "",
    s.stderr ? `\n[stderr]\n${s.stderr}` : "",
  ].filter(Boolean);
  ui.simOutput.textContent = simLines.join("\n");
}

function loadExample(exampleKey) {
  const ex = examples[exampleKey];
  if (!ex) return;
  ui.dutEditor.value = ex.dut;
  ui.tbEditor.value = ex.tb;
  ui.topModule.value = ex.top;
  ui.flags.value = ex.flags;
  ui.plusargs.value = "";
  ui.compileOutput.textContent = "";
  ui.simOutput.textContent = "";
  ui.waveSummary.textContent = "尚未產生波形。";
  ui.waveContainer.innerHTML = "";
  currentVcdText = "";
  ui.downloadVcdBtn.disabled = true;
  setStatus(`已載入範例：${ex.name}`);
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function saveProject() {
  const project = {
    top: ui.topModule.value.trim() || "tb",
    flags: ui.flags.value.trim(),
    plusargs: ui.plusargs.value.trim(),
    timeoutMs: Number(ui.timeoutMs.value) || 10000,
    dut: ui.dutEditor.value,
    tb: ui.tbEditor.value,
    savedAt: new Date().toISOString(),
  };
  downloadText("verilog-project.json", JSON.stringify(project, null, 2));
}

async function loadProjectFromFile(file) {
  const text = await file.text();
  const p = JSON.parse(text);
  if (!p || typeof p !== "object") throw new Error("JSON 格式不正確。");
  if (typeof p.dut !== "string" || typeof p.tb !== "string") {
    throw new Error("JSON 需包含 dut 與 tb 字串。");
  }
  ui.dutEditor.value = p.dut;
  ui.tbEditor.value = p.tb;
  ui.topModule.value = typeof p.top === "string" ? p.top : "tb";
  ui.flags.value = typeof p.flags === "string" ? p.flags : "-g2012";
  ui.plusargs.value = typeof p.plusargs === "string" ? p.plusargs : "";
  ui.timeoutMs.value = Number.isFinite(p.timeoutMs) ? String(p.timeoutMs) : "10000";
  setStatus("已匯入專案 JSON。", "ok");
}

function parseVcd(vcdText) {
  const lines = vcdText.replace(/\r/g, "").split("\n");
  const scopes = [];
  const defs = new Map();
  const signalOrder = [];
  let timescale = "unknown";
  let timescaleCapture = false;
  const timescaleParts = [];
  let currentTime = 0;
  let inDef = true;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (inDef) {
      if (timescaleCapture) {
        if (line === "$end") {
          if (timescaleParts.length) {
            timescale = timescaleParts.join(" ").trim();
          }
          timescaleCapture = false;
          timescaleParts.length = 0;
        } else if (line) {
          timescaleParts.push(line);
        }
        continue;
      }

      if (line.startsWith("$timescale")) {
        if (line.endsWith("$end")) {
          const ts = line.replace("$timescale", "").replace("$end", "").trim();
          if (ts) timescale = ts;
        } else {
          const tsInline = line.replace("$timescale", "").trim();
          if (tsInline) timescaleParts.push(tsInline);
          timescaleCapture = true;
        }
      } else if (line.startsWith("$scope")) {
        const parts = line.split(/\s+/);
        if (parts.length >= 3) scopes.push(parts[2]);
      } else if (line.startsWith("$upscope")) {
        scopes.pop();
      } else if (line.startsWith("$var")) {
        const parts = line.split(/\s+/);
        if (parts.length >= 6) {
          const type = parts[1];
          const width = Number(parts[2]);
          const id = parts[3];
          const refName = parts[4];
          const fullName = [...scopes, refName].join(".");
          defs.set(id, {
            id,
            type,
            width: Number.isFinite(width) ? width : 1,
            name: refName,
            fullName,
            changes: [],
          });
          signalOrder.push(id);
        }
      } else if (line.startsWith("$enddefinitions")) {
        inDef = false;
      }
      continue;
    }

    if (line.startsWith("#")) {
      currentTime = Number(line.slice(1)) || 0;
      continue;
    }

    if (/^[01xXzZ][^\s]+$/.test(line)) {
      const value = line[0].toLowerCase();
      const id = line.slice(1);
      const sig = defs.get(id);
      if (sig) sig.changes.push({ time: currentTime, value });
      continue;
    }

    if (/^[bBrR][01xXzZ_]+\s+\S+/.test(line)) {
      const [vRaw, id] = line.split(/\s+/);
      const value = vRaw.slice(1).toLowerCase().replace(/_/g, "");
      const sig = defs.get(id);
      if (sig) sig.changes.push({ time: currentTime, value });
    }
  }

  const signals = signalOrder.map((id) => defs.get(id)).filter(Boolean);
  let maxTime = 0;
  for (const s of signals) {
    for (const c of s.changes) {
      if (c.time > maxTime) maxTime = c.time;
    }
  }
  return { timescale, signals, maxTime };
}

function appendSvgText(svg, x, y, text, cls = "") {
  const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
  t.setAttribute("x", String(x));
  t.setAttribute("y", String(y));
  if (cls) t.setAttribute("class", cls);
  t.textContent = text;
  svg.appendChild(t);
}

function drawBitSignal(svg, signal, yBase, leftPad, rightPad, xScale, maxTime, rowH) {
  const yHigh = yBase + 6;
  const yLow = yBase + rowH - 10;
  const yUnknown = yBase + rowH / 2;
  let lastTime = 0;
  let lastValue = "x";

  const points = [];
  const changes = signal.changes.length ? signal.changes : [{ time: 0, value: "x" }];
  for (const ch of changes) {
    const x = leftPad + ch.time * xScale;
    const y = lastValue === "1" ? yHigh : lastValue === "0" ? yLow : yUnknown;
    points.push(`${leftPad + lastTime * xScale},${y}`, `${x},${y}`);
    const y2 = ch.value === "1" ? yHigh : ch.value === "0" ? yLow : yUnknown;
    points.push(`${x},${y2}`);
    lastTime = ch.time;
    lastValue = ch.value;
  }
  const endY = lastValue === "1" ? yHigh : lastValue === "0" ? yLow : yUnknown;
  points.push(`${leftPad + maxTime * xScale},${endY}`);

  const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  poly.setAttribute("points", points.join(" "));
  poly.setAttribute("fill", "none");
  poly.setAttribute("stroke", "#38bdf8");
  poly.setAttribute("stroke-width", "1.5");
  svg.appendChild(poly);

  const baseline = document.createElementNS("http://www.w3.org/2000/svg", "line");
  baseline.setAttribute("x1", String(leftPad));
  baseline.setAttribute("x2", String(rightPad));
  baseline.setAttribute("y1", String(yUnknown));
  baseline.setAttribute("y2", String(yUnknown));
  baseline.setAttribute("stroke", "#334155");
  baseline.setAttribute("stroke-width", "0.8");
  svg.appendChild(baseline);
}

function drawBusSignal(svg, signal, yBase, leftPad, rightPad, xScale, maxTime, rowH) {
  const yMid = yBase + rowH / 2;
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", String(leftPad));
  line.setAttribute("x2", String(rightPad));
  line.setAttribute("y1", String(yMid));
  line.setAttribute("y2", String(yMid));
  line.setAttribute("stroke", "#a78bfa");
  line.setAttribute("stroke-width", "1.2");
  svg.appendChild(line);

  const changes = signal.changes.length ? signal.changes : [{ time: 0, value: "x" }];
  for (let i = 0; i < changes.length; i += 1) {
    const ch = changes[i];
    const x = leftPad + ch.time * xScale + 2;
    const nextTime = i + 1 < changes.length ? changes[i + 1].time : maxTime;
    if (nextTime <= ch.time) continue;
    if (nextTime - ch.time < Math.max(8, maxTime / 12)) continue;
    appendSvgText(svg, x, yMid - 4, ch.value, "tickLabel");
  }
}

function renderWave(vcd) {
  ui.waveContainer.innerHTML = "";

  const interesting = vcd.signals
    .filter((s) => !s.fullName.includes("$"))
    .slice(0, 24);

  if (!interesting.length) {
    ui.waveSummary.textContent = "VCD 沒有可顯示的訊號。";
    return;
  }

  const leftPad = 230;
  const width = Math.max(1000, ui.waveContainer.clientWidth || 1000);
  const rightPad = width - 16;
  const rowH = 34;
  const timeAreaWidth = rightPad - leftPad;
  const maxTime = Math.max(vcd.maxTime, 1);
  const xScale = timeAreaWidth / maxTime;
  const height = 40 + rowH * interesting.length;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("class", "waveSvg");

  const gridColor = "#1f2937";
  const tickCount = 10;
  for (let i = 0; i <= tickCount; i += 1) {
    const t = Math.round((maxTime * i) / tickCount);
    const x = leftPad + t * xScale;
    const grid = document.createElementNS("http://www.w3.org/2000/svg", "line");
    grid.setAttribute("x1", String(x));
    grid.setAttribute("x2", String(x));
    grid.setAttribute("y1", "18");
    grid.setAttribute("y2", String(height - 8));
    grid.setAttribute("stroke", gridColor);
    grid.setAttribute("stroke-width", "1");
    svg.appendChild(grid);
    appendSvgText(svg, x + 2, 14, String(t), "tickLabel");
  }

  for (let idx = 0; idx < interesting.length; idx += 1) {
    const sig = interesting[idx];
    const yBase = 24 + idx * rowH;
    appendSvgText(svg, 8, yBase + 17, `${sig.fullName} [${sig.width}]`);

    const rowLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
    rowLine.setAttribute("x1", "0");
    rowLine.setAttribute("x2", String(width));
    rowLine.setAttribute("y1", String(yBase + rowH));
    rowLine.setAttribute("y2", String(yBase + rowH));
    rowLine.setAttribute("stroke", "#111827");
    rowLine.setAttribute("stroke-width", "1");
    svg.appendChild(rowLine);

    if (sig.width === 1) {
      drawBitSignal(svg, sig, yBase, leftPad, rightPad, xScale, maxTime, rowH);
    } else {
      drawBusSignal(svg, sig, yBase, leftPad, rightPad, xScale, maxTime, rowH);
    }
  }

  ui.waveContainer.appendChild(svg);
  ui.waveSummary.textContent = `timescale=${vcd.timescale}，signals=${vcd.signals.length}，maxTime=${vcd.maxTime}`;
}

async function ensureIcarus() {
  if (!icarusInstance) {
    setStatus("初始化 Icarus (WASM) 中...", "warn");
    icarusInstance = await Icarus.load();
  }
  return icarusInstance;
}

async function runSimulation() {
  ui.runBtn.disabled = true;
  ui.downloadVcdBtn.disabled = true;
  ui.waveContainer.innerHTML = "";
  ui.waveSummary.textContent = "執行中...";
  setStatus("模擬執行中...", "warn");

  try {
    const dut = ui.dutEditor.value;
    const tb = ui.tbEditor.value;
    const top = ui.topModule.value.trim() || "tb";
    const flags = splitArgs(ui.flags.value);
    const plusargs = splitArgs(ui.plusargs.value);
    const timeoutMs = Math.max(1000, Number(ui.timeoutMs.value) || 10000);

    const icarus = await ensureIcarus();
    const result = await icarus.run({
      files: { "dut.sv": dut, "tb.sv": tb },
      sources: ["dut.sv", "tb.sv"],
      top,
      flags,
      plusargs,
      timeoutMs,
    });

    showOutputs(result);
    if (result.compile.exitCode !== 0) {
      setStatus("編譯失敗，請修正程式碼後重試。", "err");
      ui.waveSummary.textContent = "無波形（編譯失敗）。";
      return;
    }
    if (!result.sim || result.sim.exitCode !== 0) {
      setStatus("模擬失敗，請查看模擬輸出。", "err");
      ui.waveSummary.textContent = "無波形（模擬失敗）。";
      return;
    }

    const waveFile = result.files?.["wave.vcd"];
    if (!(waveFile instanceof Uint8Array)) {
      setStatus("模擬成功（未產生 wave.vcd）。", "ok");
      ui.waveSummary.textContent = "找不到 wave.vcd，請在 testbench 加入 $dumpfile/$dumpvars。";
      return;
    }

    currentVcdText = new TextDecoder().decode(waveFile);
    const parsed = parseVcd(currentVcdText);
    renderWave(parsed);
    ui.downloadVcdBtn.disabled = false;
    setStatus("模擬成功。", "ok");
  } catch (error) {
    setStatus("執行失敗。", "err");
    ui.compileOutput.textContent = String(error?.stack || error);
    ui.simOutput.textContent = "";
    ui.waveSummary.textContent = "執行失敗。";
  } finally {
    ui.runBtn.disabled = false;
  }
}

function init() {
  Object.entries(examples).forEach(([key, ex]) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = ex.name;
    ui.exampleSelect.appendChild(opt);
  });

  ui.exampleSelect.addEventListener("change", () => loadExample(ui.exampleSelect.value));
  ui.runBtn.addEventListener("click", runSimulation);
  ui.saveBtn.addEventListener("click", saveProject);
  ui.downloadVcdBtn.addEventListener("click", () => {
    if (currentVcdText) downloadText("wave.vcd", currentVcdText);
  });
  ui.loadProjectInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await loadProjectFromFile(file);
    } catch (err) {
      setStatus(`匯入失敗：${String(err.message || err)}`, "err");
    } finally {
      ui.loadProjectInput.value = "";
    }
  });

  ui.exampleSelect.value = "counter";
  loadExample("counter");
}

init();
