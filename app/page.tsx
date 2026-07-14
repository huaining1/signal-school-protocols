"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";

type Point = { t: number; v: number };
type BusSlice = { start: number; end: number; label: string; tone?: "teal" | "blue" | "amber" | "violet" };
type WaveMarker = { t: number; label: string; kind?: "sample" | "shift" };
type Signal = {
  name: string;
  note: string;
  color?: string;
  points?: Point[];
  bus?: BusSlice[];
  markers?: WaveMarker[];
  levels?: { high?: string; mid?: string; low?: string };
};
type Phase = { label: string; start: number; end: number; title: string; detail: string };
type Pin = { name: string; role: string; direction: string; must: boolean };
type FramePart = { label: string; bits: string; detail: string; tone: string; weight?: number };
type Protocol = {
  id: string;
  order: string;
  name: string;
  fullName: string;
  kicker: string;
  tagline: string;
  summary: string;
  analogy: string;
  timingBasis: string;
  accent: string;
  soft: string;
  facts: { label: string; value: string; help: string }[];
  pins: Pin[];
  signals: Signal[];
  phases: Phase[];
  frameTitle: string;
  frame: FramePart[];
  steps: { title: string; detail: string }[];
  rules: string[];
  pitfalls: string[];
  useCases: string[];
  checklist: string[];
  byteOrder: "lsb" | "msb" | "config";
};

type FontSizeMode = "small" | "medium" | "large";

const fontSizeOptions: { id: FontSizeMode; label: string; glyph: string }[] = [
  { id: "small", label: "小字号", glyph: "A−" },
  { id: "medium", label: "标准字号", glyph: "A" },
  { id: "large", label: "大字号", glyph: "A+" },
];

function clockPoints(start: number, end: number, cycles: number, idle = 1): Point[] {
  const points: Point[] = [{ t: 0, v: idle }, { t: start, v: 0 }];
  const half = (end - start) / (cycles * 2);
  let value = 0;
  for (let i = 1; i < cycles * 2; i += 1) {
    value = value === 0 ? 1 : 0;
    points.push({ t: start + half * i, v: value });
  }
  points.push({ t: end, v: idle }, { t: 100, v: idle });
  return points;
}

function spiModeClockPoints(start: number, end: number, cycles: number, cpol: 0 | 1): Point[] {
  const width = (end - start) / cycles;
  const activeLevel = cpol === 0 ? 1 : 0;
  const points: Point[] = [{ t: 0, v: cpol }, { t: start, v: cpol }];

  for (let index = 0; index < cycles; index += 1) {
    points.push({ t: start + width * (index + 0.25), v: activeLevel });
    points.push({ t: start + width * (index + 0.75), v: cpol });
  }
  points.push({ t: end, v: cpol }, { t: 100, v: cpol });
  return points;
}

function spiModeDataPoints(start: number, end: number, bits: number[], cpha: 0 | 1, releaseAt: number, idle = 0): Point[] {
  const width = (end - start) / bits.length;
  const points: Point[] = [{ t: 0, v: idle }];

  if (cpha === 0) {
    // CPHA=0：首位必须在第一采样沿之前准备好，后续位在每个第二边沿更新。
    points.push({ t: start, v: bits[0] });
    bits.slice(1).forEach((value, index) => points.push({ t: start + width * (index + 0.75), v: value }));
  } else {
    // CPHA=1：第一边沿先推出当前位，第二边沿再采样。
    bits.forEach((value, index) => points.push({ t: start + width * (index + 0.25), v: value }));
  }

  points.push({ t: end, v: bits.at(-1) ?? idle }, { t: releaseAt, v: idle }, { t: 100, v: idle });
  return points;
}

function bitPoints(start: number, end: number, bits: number[], idleBefore = 1, idleAfter = 1): Point[] {
  const width = (end - start) / bits.length;
  const points: Point[] = [{ t: 0, v: idleBefore }];
  bits.forEach((value, index) => points.push({ t: start + width * index, v: value }));
  points.push({ t: end, v: idleAfter }, { t: 100, v: idleAfter });
  return points;
}

function drivenBitPoints(start: number, end: number, bits: number[], idleBefore: number, releaseAt: number, releasedLevel: number): Point[] {
  const width = (end - start) / bits.length;
  const points: Point[] = [{ t: 0, v: idleBefore }];
  bits.forEach((value, index) => points.push({ t: start + width * index, v: value }));
  points.push({ t: end, v: bits.at(-1) ?? releasedLevel }, { t: releaseAt, v: releasedLevel }, { t: 100, v: releasedLevel });
  return points;
}

function bitCenterMarkers(start: number, end: number, labels: string[]): WaveMarker[] {
  const width = (end - start) / labels.length;
  return labels.map((label, index) => ({ t: start + width * (index + 0.5), label }));
}

function bitSlices(start: number, end: number, bits: number[], tone: BusSlice["tone"] = "blue"): BusSlice[] {
  const width = (end - start) / bits.length;
  return bits.map((bit, index) => ({
    start: start + width * index,
    end: start + width * (index + 1),
    label: String(bit),
    tone,
  }));
}

function i2cSdaPoints(start: number, end: number, bits: number[], startEdge: number, stopEdge: number): Point[] {
  const width = (end - start) / bits.length;
  const points: Point[] = [{ t: 0, v: 1 }, { t: startEdge, v: 0 }];

  // 每一位都在 SCL 下降后的低电平区更新，并在随后整个高电平区保持稳定。
  bits.forEach((value, index) => points.push({ t: start + width * (index + 0.12), v: value }));
  points.push({ t: end, v: bits.at(-1) ?? 1 }, { t: stopEdge, v: 1 }, { t: 100, v: 1 });
  return points;
}

const i2cDataStart = 8;
const i2cDataEnd = 92;
const i2cBits = [
  1, 0, 1, 0, 0, 0, 0, // 7-bit address 0x50, MSB first
  0,                      // W
  0,                      // ACK
  1, 0, 1, 0, 0, 0, 1, 1, // data 0xA3, MSB first
  0,                      // ACK
];
const i2cBitWidth = (i2cDataEnd - i2cDataStart) / i2cBits.length;

const canDataStart = 8;
const canDataEnd = 92;
const canIdA = [0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 1]; // Standard ID 0x123
const canIdB = [0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1]; // Standard ID 0x12B
const canBusBits = [0, ...canIdA]; // SOF + winning identifier
const canBitWidth = (canDataEnd - canDataStart) / canBusBits.length;

const rs232DataStart = 10;
const rs232DataEnd = 92;
const rs232Bits = [0, 1, 0, 1, 1, 0, 0, 1, 0, 1]; // 8N1, data 0x4D LSB first
const rs232BitWidth = (rs232DataEnd - rs232DataStart) / rs232Bits.length;

const rs485DataStart = 14;
const rs485DataEnd = 86;
const rs485Bits = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]; // 8N1, data 0x55 LSB first
const rs485BitWidth = (rs485DataEnd - rs485DataStart) / rs485Bits.length;

type SpiModeId = 0 | 1 | 2 | 3;
type SpiModeInfo = {
  id: SpiModeId;
  cpol: 0 | 1;
  cpha: 0 | 1;
  idle: "低" | "高";
  leading: "上升沿" | "下降沿";
  trailing: "上升沿" | "下降沿";
  sample: "上升沿" | "下降沿";
  shift: "上升沿" | "下降沿";
  rhythm: string;
  firstBit: string;
};

const spiModes: SpiModeInfo[] = [
  { id: 0, cpol: 0, cpha: 0, idle: "低", leading: "上升沿", trailing: "下降沿", sample: "上升沿", shift: "下降沿", rhythm: "低空闲 · 第一沿采样", firstBit: "CS 有效后先准备 b7，再等第一个上升沿采样。" },
  { id: 1, cpol: 0, cpha: 1, idle: "低", leading: "上升沿", trailing: "下降沿", sample: "下降沿", shift: "上升沿", rhythm: "低空闲 · 第二沿采样", firstBit: "第一个上升沿推出 b7，随后在下降沿采样。" },
  { id: 2, cpol: 1, cpha: 0, idle: "高", leading: "下降沿", trailing: "上升沿", sample: "下降沿", shift: "上升沿", rhythm: "高空闲 · 第一沿采样", firstBit: "CS 有效后先准备 b7，再等第一个下降沿采样。" },
  { id: 3, cpol: 1, cpha: 1, idle: "高", leading: "下降沿", trailing: "上升沿", sample: "上升沿", shift: "下降沿", rhythm: "高空闲 · 第二沿采样", firstBit: "第一个下降沿推出 b7，随后在上升沿采样。" },
];

const spiLabStart = 12;
const spiLabEnd = 88;
const spiLabBits = [1, 0, 1, 0, 0, 1, 1, 0]; // 0xA6, MSB first
const spiLabBitWidth = (spiLabEnd - spiLabStart) / spiLabBits.length;

type CanFrameVariantId = "classic-base" | "classic-extended" | "fd-base" | "fd-extended";
type CanFieldGroup = "start" | "arbitration" | "control" | "data" | "crc" | "ack" | "end";
type CanDetailedField = {
  label: string;
  bits: string;
  detail: string;
  group: CanFieldGroup;
  tone: "teal" | "blue" | "amber" | "violet";
  weight?: number;
};
type CanFrameVariant = {
  id: CanFrameVariantId;
  shortName: string;
  title: string;
  subtitle: string;
  identifier: string;
  payload: string;
  remote: string;
  fields: CanDetailedField[];
};

const canFrameVariants: CanFrameVariant[] = [
  {
    id: "classic-base",
    shortName: "2.0A 标准帧",
    title: "经典 CAN 基础数据帧（CBFF）",
    subtitle: "通常口语称 CAN 2.0A 标准帧：11 位标识符，最多 8 Byte。",
    identifier: "11 bit",
    payload: "0～8 Byte",
    remote: "支持",
    fields: [
      { label: "SOF", bits: "1 bit", detail: "Start of Frame。总线空闲为隐性 1；发送一个显性 0，使所有节点同步并开始一帧。", group: "start", tone: "amber" },
      { label: "BASE ID", bits: "11 bit", detail: "标准标识符，MSB 先发。它表示消息内容并参与逐位仲裁，不应简单理解成节点地址。", group: "arbitration", tone: "violet", weight: 3 },
      { label: "RTR", bits: "1 bit", detail: "Remote Transmission Request。数据帧发送显性 0；经典远程帧发送隐性 1，因此相同 ID 下数据帧优先。", group: "arbitration", tone: "violet" },
      { label: "IDE", bits: "1 bit", detail: "Identifier Extension。基础格式固定为显性 0；扩展格式在相应位置发送隐性 1。", group: "control", tone: "teal" },
      { label: "r0", bits: "1 bit", detail: "保留位，经典基础格式中按规范发送显性 0。", group: "control", tone: "teal" },
      { label: "DLC", bits: "4 bit", detail: "Data Length Code。经典 CAN 数据帧中表示 0～8 Byte；9～15 不是 9～15 Byte。", group: "control", tone: "teal", weight: 1.3 },
      { label: "DATA", bits: "0～64 bit", detail: "0～8 个数据字节。CAN 只搬运字节，不规定大小端、信号缩放和物理含义，这些由上层约定。", group: "data", tone: "blue", weight: 4 },
      { label: "CRC-15", bits: "15 bit", detail: "CRC 序列。接收节点用同一多项式计算并比较，用来发现帧内传输错误。", group: "crc", tone: "teal", weight: 2.2 },
      { label: "CRC DEL", bits: "1 bit", detail: "CRC delimiter，固定为隐性 1。它属于 CRC 字段，也是格式检查点。", group: "crc", tone: "teal" },
      { label: "ACK SLOT", bits: "1 bit", detail: "发送节点释放总线并发送隐性 1；任一正确接收整帧的节点可用显性 0 覆盖它。ACK 只证明链路层收到。", group: "ack", tone: "amber", weight: 1.3 },
      { label: "ACK DEL", bits: "1 bit", detail: "ACK delimiter，固定为隐性 1。", group: "ack", tone: "amber" },
      { label: "EOF", bits: "7 bit", detail: "End of Frame，7 个连续隐性位。到这里数据帧本体结束。", group: "end", tone: "violet", weight: 1.8 },
    ],
  },
  {
    id: "classic-extended",
    shortName: "2.0B 扩展帧",
    title: "经典 CAN 扩展数据帧（CEFF）",
    subtitle: "CAN 2.0B 引入 29 位扩展标识符；Part B 同时也允许标准帧。",
    identifier: "29 bit",
    payload: "0～8 Byte",
    remote: "支持",
    fields: [
      { label: "SOF", bits: "1 bit", detail: "一个显性位开始帧并同步各节点。", group: "start", tone: "amber" },
      { label: "BASE ID", bits: "11 bit", detail: "29 位标识符的高 11 位，也称 base identifier。", group: "arbitration", tone: "violet", weight: 2.6 },
      { label: "SRR", bits: "1 bit", detail: "Substitute Remote Request，经典扩展帧中固定为隐性 1。若同一基础 ID 的标准数据帧发送 RTR=0，它会在这里获胜。", group: "arbitration", tone: "violet" },
      { label: "IDE", bits: "1 bit", detail: "扩展格式固定为隐性 1，表示后面还有 18 位标识符扩展。", group: "arbitration", tone: "violet" },
      { label: "EXT ID", bits: "18 bit", detail: "标识符的低 18 位，与前面的 11 位共同组成 29 位 ID。", group: "arbitration", tone: "violet", weight: 3.4 },
      { label: "RTR", bits: "1 bit", detail: "扩展数据帧为显性 0，扩展远程帧为隐性 1。", group: "arbitration", tone: "violet" },
      { label: "r1", bits: "1 bit", detail: "扩展格式控制字段中的保留位，发送显性 0。", group: "control", tone: "teal" },
      { label: "r0", bits: "1 bit", detail: "保留位，发送显性 0。", group: "control", tone: "teal" },
      { label: "DLC", bits: "4 bit", detail: "经典 CAN 中编码 0～8 Byte 数据长度。", group: "control", tone: "teal", weight: 1.3 },
      { label: "DATA", bits: "0～64 bit", detail: "0～8 个数据字节。扩展 ID 并没有增加经典 CAN 的载荷上限。", group: "data", tone: "blue", weight: 4 },
      { label: "CRC-15", bits: "15 bit", detail: "15 位 CRC 序列；扩展帧更长、开销更大，但仍使用经典 CAN 的 CRC-15。", group: "crc", tone: "teal", weight: 2.2 },
      { label: "CRC DEL", bits: "1 bit", detail: "固定隐性 1 的 CRC 分隔位。", group: "crc", tone: "teal" },
      { label: "ACK SLOT", bits: "1 bit", detail: "正确接收者以显性 0 应答，发送者在此发送隐性 1。", group: "ack", tone: "amber", weight: 1.3 },
      { label: "ACK DEL", bits: "1 bit", detail: "固定隐性 1 的 ACK 分隔位。", group: "ack", tone: "amber" },
      { label: "EOF", bits: "7 bit", detail: "7 个隐性位结束帧。", group: "end", tone: "violet", weight: 1.8 },
    ],
  },
  {
    id: "fd-base",
    shortName: "CAN FD 基础帧",
    title: "CAN FD 基础数据帧（FBFF）",
    subtitle: "保留 11 位标识符，把载荷扩展到 64 Byte，并可在数据阶段切换位率。",
    identifier: "11 bit",
    payload: "0～64 Byte",
    remote: "不支持",
    fields: [
      { label: "SOF", bits: "1 bit", detail: "显性 0 开始帧，仍使用标称位时序。", group: "start", tone: "amber" },
      { label: "BASE ID", bits: "11 bit", detail: "11 位标识符，仲裁规则与经典 CAN 相同。", group: "arbitration", tone: "violet", weight: 3 },
      { label: "RRS", bits: "1 bit", detail: "Remote Request Substitution，固定发送显性 0。CAN FD 没有远程帧。", group: "arbitration", tone: "violet" },
      { label: "IDE", bits: "1 bit", detail: "基础格式发送显性 0。", group: "control", tone: "teal" },
      { label: "FDF", bits: "1 bit", detail: "FD Format，发送隐性 1，告诉 FD 控制器这是 CAN FD 帧而不是经典帧。", group: "control", tone: "teal" },
      { label: "res", bits: "1 bit", detail: "保留位，发送显性 0。", group: "control", tone: "teal" },
      { label: "BRS", bits: "1 bit", detail: "Bit Rate Switch。隐性 1 表示从该位采样点切换到数据位率；显性 0 表示整帧沿用标称位率。", group: "control", tone: "teal", weight: 1.2 },
      { label: "ESI", bits: "1 bit", detail: "Error State Indicator。显性 0 表示发送节点 error active；隐性 1 表示 error passive。", group: "control", tone: "teal", weight: 1.2 },
      { label: "DLC", bits: "4 bit", detail: "0～8 仍直接对应字节数；9～15 映射为 12、16、20、24、32、48、64 Byte。", group: "control", tone: "teal", weight: 1.4 },
      { label: "DATA", bits: "0～512 bit", detail: "0～64 Byte。若应用长度不是 FD 可表示的离散长度，需要填充到下一档并由上层记录真实长度。", group: "data", tone: "blue", weight: 5 },
      { label: "CRC-17/21", bits: "17 / 21 bit", detail: "载荷不超过 16 Byte 使用 CRC-17；20～64 Byte 使用 CRC-21。ISO CAN FD 的 CRC 字段还保护填充位计数。", group: "crc", tone: "teal", weight: 2.8 },
      { label: "CRC DEL", bits: "1 bit", detail: "CRC 分隔位；随后回到标称位率完成 ACK 和帧尾。", group: "crc", tone: "teal" },
      { label: "ACK SLOT", bits: "1 bit", detail: "正确接收 CAN FD 帧的节点发送显性 ACK。", group: "ack", tone: "amber", weight: 1.3 },
      { label: "ACK DEL", bits: "1 bit", detail: "固定隐性 1。", group: "ack", tone: "amber" },
      { label: "EOF", bits: "7 bit", detail: "7 个隐性位结束 CAN FD 帧。", group: "end", tone: "violet", weight: 1.8 },
    ],
  },
  {
    id: "fd-extended",
    shortName: "CAN FD 扩展帧",
    title: "CAN FD 扩展数据帧（FEFF）",
    subtitle: "29 位标识符 + CAN FD 控制字段；既扩大 ID 空间，也扩大载荷。",
    identifier: "29 bit",
    payload: "0～64 Byte",
    remote: "不支持",
    fields: [
      { label: "SOF", bits: "1 bit", detail: "显性 0 开始帧。", group: "start", tone: "amber" },
      { label: "BASE ID", bits: "11 bit", detail: "29 位标识符的高 11 位。", group: "arbitration", tone: "violet", weight: 2.6 },
      { label: "SRR", bits: "1 bit", detail: "位于经典 RTR 对应位置。CAN FD 扩展格式的接收判决不使用该位值；真正区分基础/扩展格式的是后面的 IDE。", group: "arbitration", tone: "violet" },
      { label: "IDE", bits: "1 bit", detail: "隐性 1，表示使用扩展标识符。", group: "arbitration", tone: "violet" },
      { label: "EXT ID", bits: "18 bit", detail: "标识符低 18 位，与 BASE ID 合成 29 位 ID。", group: "arbitration", tone: "violet", weight: 3.4 },
      { label: "RRS", bits: "1 bit", detail: "固定显性 0；FD 格式不支持远程帧。", group: "arbitration", tone: "violet" },
      { label: "FDF", bits: "1 bit", detail: "隐性 1，声明 FD 帧格式。", group: "control", tone: "teal" },
      { label: "res", bits: "1 bit", detail: "保留位，显性 0。", group: "control", tone: "teal" },
      { label: "BRS", bits: "1 bit", detail: "隐性 1 时启用更快的数据位率，显性 0 时不切换。", group: "control", tone: "teal", weight: 1.2 },
      { label: "ESI", bits: "1 bit", detail: "发送节点错误状态：显性为 error active，隐性为 error passive。", group: "control", tone: "teal", weight: 1.2 },
      { label: "DLC", bits: "4 bit", detail: "采用 CAN FD 长度映射，最大 64 Byte。", group: "control", tone: "teal", weight: 1.4 },
      { label: "DATA", bits: "0～512 bit", detail: "0～64 Byte 数据。29 位 ID 与 64 Byte 载荷是两个独立维度。", group: "data", tone: "blue", weight: 5 },
      { label: "CRC-17/21", bits: "17 / 21 bit", detail: "按载荷长度选择 CRC-17 或 CRC-21，并带 ISO CAN FD 的附加保护。", group: "crc", tone: "teal", weight: 2.8 },
      { label: "CRC DEL", bits: "1 bit", detail: "CRC 分隔位，之后使用标称位时序。", group: "crc", tone: "teal" },
      { label: "ACK SLOT", bits: "1 bit", detail: "正确接收者发送显性 ACK。", group: "ack", tone: "amber", weight: 1.3 },
      { label: "ACK DEL", bits: "1 bit", detail: "固定隐性 1。", group: "ack", tone: "amber" },
      { label: "EOF", bits: "7 bit", detail: "7 个隐性位结束帧。", group: "end", tone: "violet", weight: 1.8 },
    ],
  },
];

const canDlcMap = [
  { dlc: 0, bytes: 0 }, { dlc: 1, bytes: 1 }, { dlc: 2, bytes: 2 }, { dlc: 3, bytes: 3 },
  { dlc: 4, bytes: 4 }, { dlc: 5, bytes: 5 }, { dlc: 6, bytes: 6 }, { dlc: 7, bytes: 7 },
  { dlc: 8, bytes: 8 }, { dlc: 9, bytes: 12 }, { dlc: 10, bytes: 16 }, { dlc: 11, bytes: 20 },
  { dlc: 12, bytes: 24 }, { dlc: 13, bytes: 32 }, { dlc: 14, bytes: 48 }, { dlc: 15, bytes: 64 },
];

const canInterviewQuestions = [
  { q: "CAN 2.0A 和 CAN 2.0B 到底有什么区别？", a: "2.0A 描述 11 位标识符的基础格式；2.0B 增加 29 位扩展格式，并同时包含基础格式。两者都属于经典 CAN，单帧数据仍最多 8 Byte；2.0B 不是更高波特率版本。" },
  { q: "为什么说“CAN 2.0B 就是扩展帧”不够严谨？", a: "因为 Part B 定义并支持标准与扩展两种格式。日常交流里把 29 位帧简称为“2.0B 帧”很常见，但面试时应说明这是口语简化。" },
  { q: "标准数据帧的完整字段是什么？IFS 算不算帧字段？", a: "SOF → 11-bit ID → RTR → IDE → r0 → DLC → DATA → CRC sequence → CRC delimiter → ACK slot → ACK delimiter → EOF。EOF 后才进入 IFS；其中最先的 Intermission 为 3 个隐性位，所以 IFS 不属于数据帧本体。" },
  { q: "ID 越小优先级越高，任何时候都成立吗？", a: "它是对常见数据帧的简写。真正参与仲裁的是整个仲裁字段；显性 0 覆盖隐性 1。ID 相同后，还可能由 RTR、SRR、IDE 等位继续决定胜负。" },
  { q: "相同 ID 的数据帧和远程帧谁赢？", a: "经典 CAN 中数据帧 RTR=0（显性），远程帧 RTR=1（隐性），所以数据帧赢。CAN FD 已取消远程帧，对应位置改为固定显性的 RRS。" },
  { q: "相同 11 位前缀的标准帧和扩展帧谁赢？", a: "标准帧优先。标准数据帧可在 RTR/SRR 位置取胜；若标准帧是远程帧，则通常在 IDE 位以显性 0 战胜扩展帧的隐性 1。" },
  { q: "两个节点使用完全相同的 ID 同时发送会怎样？", a: "仲裁阶段无法区分它们。如果后续每一位也完全相同，且还有其他接收节点提供 ACK，它们可能像一个发送者一样完成；若数据或控制位不同，发送隐性却读到显性的节点会检测位错误并触发错误处理。因此系统设计应避免多个生产者用同一 ID 发送不同内容。" },
  { q: "ACK 到底证明了什么？", a: "只证明至少一个其他节点在链路层正确接收了该帧。它不证明目标应用存在、验收过滤器接纳、软件读取、业务处理完成，更不是端到端响应。" },
  { q: "节点的验收过滤器不接收某个 ID，还会 ACK 吗？", a: "通常会。控制器先校验帧并参与 ACK，再用验收过滤决定是否把消息交给接收缓冲区。ACK 因此不能证明某个特定节点收到了该 ID。" },
  { q: "为什么只有一个 CAN 节点时常持续 ACK Error？", a: "发送节点不会给自己提供 ACK；总线上没有另一个正确接收者把 ACK slot 拉成显性，所以发送器报告 ACK 错误并自动重发。调试时可用控制器的 loopback/silent 模式，但它不等价于真实总线。" },
  { q: "经典 CAN 有哪四种帧？", a: "数据帧、远程帧、错误帧、过载帧。远程帧只存在于经典 CAN；现代上层协议通常更偏向显式请求/响应数据帧。" },
  { q: "位填充规则是什么，覆盖哪些范围？", a: "经典 CAN 从 SOF 到 CRC sequence，连续出现 5 个相同位后插入 1 个相反的 stuff bit；接收端删除它。CRC delimiter、ACK 和 EOF 等固定格式区不使用这种动态填充。CAN FD 的 CRC 区还有固定填充位与填充计数保护。" },
  { q: "CAN 能检测哪五类错误？", a: "Bit Error（发送与回读不符）、Stuff Error（违反填充规则）、CRC Error、Form Error（固定格式位非法）、ACK Error（发送者未见显性 ACK）。仲裁中发送隐性却读到显性不算位错误，而是正常输掉仲裁。" },
  { q: "Error Active、Error Passive、Bus Off 怎么区分？", a: "TEC 与 REC 都小于 128 时为 error active；任一达到 128 进入 error passive；TEC 达到 256 进入 bus off 并停止影响总线。各类错误对计数器的加减权重不同，不能简单理解为“一次错误加一”。" },
  { q: "主动错误标志和被动错误标志有什么差别？", a: "Error-active 节点发送 6 个显性位，故意破坏当前帧让全网察觉；error-passive 节点发送 6 个隐性位，本身不能覆盖正常流量，从而限制故障节点继续扰乱总线。" },
  { q: "Bus Off 后如何恢复？", a: "协议层要求节点观察到 128 次“11 个连续隐性位”的恢复条件后才可重新参与；具体 MCU 还可能要求软件重新初始化或显式请求恢复。工程上应先消除根因，避免无条件快速重连。" },
  { q: "CAN FD 比经典 CAN 多了哪些关键控制位？", a: "FDF 区分 FD 格式，BRS 决定是否切换数据位率，ESI 报告发送节点的错误状态；RTR 被 RRS 取代，因此 CAN FD 没有远程帧。" },
  { q: "CAN FD 的 DLC=15 是 15 Byte 吗？", a: "不是。DLC 0～8 直接对应 0～8 Byte；9～15 依次对应 12、16、20、24、32、48、64 Byte。应用长度不在这些档位时通常填充到下一档。" },
  { q: "经典 CAN 节点能和 CAN FD 节点混在同一总线吗？", a: "FD 控制器可以发送经典帧，所以全网只发经典帧时通常可以共存；普通经典节点无法解析 FD 帧，见到 FDF 等位会报错并破坏通信，除非它是 FD-tolerant 或在 FD 通信时保持静默。" },
  { q: "为什么 CAN FD 仲裁正常，一开 BRS 高速数据段就失败？", a: "重点检查数据阶段的独立位时序、FD 收发器带宽、支线与终端、传播延迟、振铃以及发送延迟补偿 TDC。标称阶段能工作只说明低速部分成立，不能证明高速数据阶段还有足够采样裕量。" },
  { q: "断电测 CAN_H 与 CAN_L 为什么常见约 60 Ω？", a: "高速 CAN 主干两端各有一个 120 Ω 终端，两者从任一节点看是并联，等效约 60 Ω。若测到约 120 Ω，常见是少了一端；明显更低可能终端过多，但测量还会受板上其他电路影响。" },
  { q: "采样点、SJW 与 TQ 分别是什么？", a: "一个位时间由多个 Time Quantum 组成；采样点通常位于 Phase_Seg1 结束处；SJW 是重同步时单次允许调整的最大 TQ 数。采样点配置必须结合位率、传播延迟、振荡器误差和网络拓扑。" },
];

const protocols: Protocol[] = [
  {
    id: "uart",
    order: "01",
    name: "UART",
    fullName: "通用异步收发器",
    kicker: "没有时钟线，双方靠约定速度对齐",
    tagline: "像两个人提前约好语速，然后轮流按固定格式报数。",
    summary: "UART 定义的是字节怎样被装进一帧、按什么节奏从 TX 发出去。它通常存在于 MCU 内部，输出的是逻辑电平，不等于 RS-232 或 RS-485。",
    analogy: "双方先约好每秒说多少个符号。接收方看到起始位后启动自己的计时器，在每一位的中间采样。",
    timingBasis: "协议级理想时序 · 8N1 发送 0x55；10 个等宽位单元，采样标记位于每一位中心。真实允许误差由两端时钟精度和 UART 外设规格决定。",
    accent: "#2878d0",
    soft: "#eaf3fd",
    facts: [
      { label: "同步方式", value: "异步", help: "没有单独时钟线" },
      { label: "基本连线", value: "TX / RX / GND", help: "收发交叉连接" },
      { label: "常见拓扑", value: "点对点", help: "协议本身没有地址" },
      { label: "双工", value: "全双工", help: "TX 与 RX 可同时工作" },
      { label: "典型格式", value: "8N1", help: "8 数据位、无校验、1 停止位" },
    ],
    pins: [
      { name: "TX", role: "本机发送数据", direction: "输出", must: true },
      { name: "RX", role: "本机接收数据", direction: "输入", must: true },
      { name: "GND", role: "共同电压参考", direction: "参考", must: true },
      { name: "RTS / CTS", role: "可选硬件流控", direction: "双向控制", must: false },
    ],
    signals: [
      { name: "TX", note: "发送 0x55：START + D0…D7 + STOP，低位先发", points: bitPoints(12, 92, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], 1, 1), levels: { high: "1", low: "0" } },
      { name: "帧字段", note: "字段边界与上方 10 个等宽位严格对齐", bus: [
        { start: 12, end: 20, label: "START", tone: "amber" },
        { start: 20, end: 84, label: "0x55 · LSB first", tone: "blue" },
        { start: 84, end: 92, label: "STOP", tone: "teal" },
      ] },
      { name: "采样点", note: "理想采样位置：每个位单元的中心", markers: bitCenterMarkers(12, 92, ["S", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "STOP"]) },
    ],
    phases: [
      { label: "空闲", start: 0, end: 12, title: "线路空闲时通常保持高电平", detail: "接收器持续观察 RX。长时间的高电平表示当前没有新帧。" },
      { label: "起始位", start: 12, end: 20, title: "一个完整位时间的低电平", detail: "下降沿提醒接收器：新的一帧开始了。接收器从这里建立采样节奏。" },
      { label: "数据位", start: 20, end: 84, title: "数据通常从最低位 LSB 开始", detail: "0x55 的二进制是 0101 0101；在线路上看到的发送顺序是从 bit0 到 bit7。" },
      { label: "停止位", start: 84, end: 92, title: "高电平结束本帧", detail: "停止位给接收器重新同步和准备下一帧的时间；若此处仍为低，可能产生帧错误。" },
    ],
    frameTitle: "最常见的 UART 8N1 帧",
    frame: [
      { label: "START", bits: "1 bit", detail: "固定为逻辑 0", tone: "amber", weight: 1 },
      { label: "DATA", bits: "8 bits", detail: "常见 5～9 位，8 位最普遍；通常 LSB 先发", tone: "blue", weight: 5 },
      { label: "PARITY", bits: "可选 1 bit", detail: "奇校验、偶校验或无校验，只能发现部分错误", tone: "violet", weight: 1.4 },
      { label: "STOP", bits: "1 / 1.5 / 2 bits", detail: "固定为逻辑 1", tone: "teal", weight: 1.5 },
    ],
    steps: [
      { title: "双方配置相同参数", detail: "波特率、数据位、校验位和停止位必须一致，例如 115200、8N1。" },
      { title: "发送器拉低 TX", detail: "起始位的下降沿让接收器知道一帧开始。" },
      { title: "接收器按自己的时钟采样", detail: "通常会过采样，并尽量在每个位的中央判断 0 或 1。" },
      { title: "停止位结束本帧", detail: "UART 本身不带地址、长度、ACK 或 CRC；这些要由上层协议补充。" },
    ],
    rules: ["位时间 = 1 ÷ 波特率", "8N1 发送 1 字节需要 10 个位时间", "TX 要接对方 RX，RX 要接对方 TX", "两端必须有共同参考地"],
    pitfalls: ["把 UART、TTL、RS-232 当成同一件事", "两端波特率或 8N1 参数不一致", "TX 接 TX、RX 接 RX", "3.3 V 与 5 V 逻辑电平不兼容"],
    useCases: ["MCU 调试串口", "GPS / 蓝牙模块", "启动日志", "设备命令行"],
    checklist: ["先确认电平是 3.3 V、5 V 还是经过收发器", "示波器先看空闲电平和位宽", "再核对波特率与 8N1", "最后检查是否需要上层帧头和校验"],
    byteOrder: "lsb",
  },
  {
    id: "i2c",
    order: "02",
    name: "I²C",
    fullName: "集成电路总线（也常写作 IIC）",
    kicker: "两根线挂多个器件，用地址找到目标",
    tagline: "像一间教室：老师控制节奏，先点名，再问答。",
    summary: "I²C 使用 SCL 和 SDA 两根开漏线。主机产生时钟并发送地址，被选中的从机用 ACK 回应。线上的高电平来自上拉电阻，而不是设备主动推高。",
    analogy: "主机先发 START 让全班注意，再念 7 位地址和读写方向。只有被点到的从机在第 9 个时钟把 SDA 拉低表示“收到”。",
    timingBasis: "协议级严格示例 · 向 7 位地址 0x50 写入 0xA3：7 位地址 + W + ACK + 8 位数据 + ACK，共 18 个 SCL 脉冲。SDA 只在 SCL 低电平区更新，START/STOP 除外。",
    accent: "#0e8c87",
    soft: "#e5f6f3",
    facts: [
      { label: "同步方式", value: "同步", help: "SCL 提供时钟" },
      { label: "基本连线", value: "SCL / SDA", help: "还需要上拉电阻与 GND" },
      { label: "常见拓扑", value: "一主多从", help: "也支持多主" },
      { label: "双工", value: "半双工", help: "数据共用一根 SDA" },
      { label: "位序", value: "MSB first", help: "高位先发送" },
    ],
    pins: [
      { name: "SCL", role: "串行时钟；通常由主机产生", direction: "开漏双向", must: true },
      { name: "SDA", role: "地址、数据和 ACK 共用", direction: "开漏双向", must: true },
      { name: "VCC + 上拉", role: "让释放后的线路回到高电平", direction: "电气条件", must: true },
      { name: "GND", role: "共同电压参考", direction: "参考", must: true },
    ],
    signals: [
      { name: "SCL", note: "两组 8+1：地址字节后 ACK，数据字节后 ACK", points: clockPoints(i2cDataStart, i2cDataEnd, 18, 1), levels: { high: "H", low: "L" } },
      { name: "SDA", note: "高电平期稳定；每位在 SCL 下降后的低电平期更新", points: i2cSdaPoints(i2cDataStart, i2cDataEnd, i2cBits, 4, 96), color: "#0e8c87", levels: { high: "1", low: "0" } },
      { name: "位值", note: "10100000｜ACK 0｜10100011｜ACK 0", bus: i2cBits.map((bit, index) => ({
        start: i2cDataStart + i2cBitWidth * index,
        end: i2cDataStart + i2cBitWidth * (index + 1),
        label: String(bit),
        tone: index < 7 || (index >= 9 && index < 17) ? "blue" : index === 7 ? "violet" : "teal",
      })) },
      { name: "解码", note: "所有字段边界都与上方 SCL 位单元严格对齐", bus: [
        { start: 0, end: i2cDataStart, label: "START", tone: "amber" },
        { start: i2cDataStart, end: i2cDataStart + i2cBitWidth * 7, label: "ADDR 0x50", tone: "blue" },
        { start: i2cDataStart + i2cBitWidth * 7, end: i2cDataStart + i2cBitWidth * 8, label: "W", tone: "violet" },
        { start: i2cDataStart + i2cBitWidth * 8, end: i2cDataStart + i2cBitWidth * 9, label: "ACK", tone: "teal" },
        { start: i2cDataStart + i2cBitWidth * 9, end: i2cDataStart + i2cBitWidth * 17, label: "DATA 0xA3", tone: "blue" },
        { start: i2cDataStart + i2cBitWidth * 17, end: i2cDataEnd, label: "ACK", tone: "teal" },
        { start: i2cDataEnd, end: 100, label: "STOP", tone: "amber" },
      ] },
    ],
    phases: [
      { label: "START", start: 0, end: i2cDataStart, title: "SCL 为高时，SDA 从高变低", detail: "图中 START 边沿位于 4% 处；随后 SCL 拉低，主机才准备第一个地址位。所有从机从这里开始监听。" },
      { label: "地址 + R/W", start: i2cDataStart, end: i2cDataStart + i2cBitWidth * 8, title: "7 位地址 1010000，再发送 W=0", detail: "0x50 按 MSB first 发出；拼接写方向位后，线上第一个字节是 1010 0000，也就是 0xA0。" },
      { label: "地址 ACK", start: i2cDataStart + i2cBitWidth * 8, end: i2cDataStart + i2cBitWidth * 9, title: "第 9 个时钟由从机拉低 SDA", detail: "主机在 ACK 位释放 SDA；被寻址从机在 SCL 高电平阶段保持低电平，表示确认。" },
      { label: "数据 + ACK", start: i2cDataStart + i2cBitWidth * 9, end: i2cDataEnd, title: "数据 0xA3 占 8 拍，随后再用 1 拍确认", detail: "数据按 1010 0011 发送，最后一拍 ACK=0。到这里总计正好经过 18 个完整 SCL 脉冲。" },
      { label: "STOP", start: i2cDataEnd, end: 100, title: "SCL 保持高时，SDA 从低变高", detail: "图中 SDA 在 96% 处上升形成 STOP；在此之前最后一个 ACK 位已经完整结束。" },
    ],
    frameTitle: "一次典型的 7 位地址写操作",
    frame: [
      { label: "START", bits: "条件", detail: "不是普通数据位，而是特殊边沿组合", tone: "amber", weight: 1 },
      { label: "ADDRESS", bits: "7 bits", detail: "目标从机地址，MSB 先发", tone: "blue", weight: 4 },
      { label: "R/W", bits: "1 bit", detail: "0=写，1=读", tone: "violet", weight: 1 },
      { label: "ACK", bits: "第 9 clock", detail: "接收方拉低 SDA", tone: "teal", weight: 1.3 },
      { label: "DATA", bits: "8 bits × N", detail: "每个字节后都有 ACK/NACK", tone: "blue", weight: 5 },
      { label: "STOP", bits: "条件", detail: "释放总线", tone: "amber", weight: 1 },
    ],
    steps: [
      { title: "总线空闲", detail: "上拉电阻使 SCL 和 SDA 都为高电平。任何设备只主动拉低，不主动推高。" },
      { title: "主机发 START 和地址", detail: "所有从机看到 START，但只有地址匹配的设备继续响应。" },
      { title: "接收方在第 9 拍 ACK", detail: "ACK 是一次握手；没有 ACK 常见于地址错误、器件未供电或线路问题。" },
      { title: "逐字节传输", detail: "SDA 一般只在 SCL 低电平时改变，SCL 高时接收方读取当前位。" },
      { title: "STOP 或 Repeated START", detail: "STOP 释放总线；重复起始常用于“先写寄存器地址，再立即读数据”。" },
    ],
    rules: ["线路必须有合适的上拉电阻", "SDA 在 SCL 高时应稳定，START/STOP 除外", "地址字节中的 7 位地址不要与含 R/W 的 8 位写法混淆", "总线速度受上拉、电容和器件能力共同限制"],
    pitfalls: ["漏装上拉电阻或上拉过大，导致上升沿太慢", "把 0xA0 当成 7 位地址；它可能其实是 0x50 左移后的写地址字节", "SCL/SDA 交叉", "主从电压不兼容或总线电容过大"],
    useCases: ["温度 / 湿度传感器", "EEPROM", "RTC 实时时钟", "板内配置器件"],
    checklist: ["空闲时确认 SCL/SDA 都能回到高电平", "从 START 开始数 8+1 个时钟", "先解 7 位地址与 R/W", "再看第 9 拍是否 ACK", "最后检查 STOP 或重复起始"],
    byteOrder: "msb",
  },
  {
    id: "spi",
    order: "03",
    name: "SPI",
    fullName: "串行外设接口",
    kicker: "线多一些，换来简单、快速和全双工",
    tagline: "像传送带：片选打开通道，时钟每走一格，双方同时交换一位。",
    summary: "SPI 通常由主机控制 SCLK 和 CS。MOSI 与 MISO 可在同一组时钟中同时交换数据；CPOL 与 CPHA 组合成 Mode 0～3，决定时钟空闲电平以及采样、更新数据所用的边沿。",
    analogy: "主机先把某个从机的门牌 CS 拉低，再摇动时钟。每摇一下，主机和从机都可以把一位数据推到对方。",
    timingBasis: "协议级理想时序 · SPI Mode 0（CPOL=0、CPHA=0）：数据在下降沿更新，在下一上升沿采样。示例严格使用 8 个时钟交换 MOSI 0xA6 与 MISO 0x3C。",
    accent: "#3467c9",
    soft: "#edf2fd",
    facts: [
      { label: "同步方式", value: "同步", help: "SCLK 提供时钟" },
      { label: "基本连线", value: "4 根", help: "SCLK / MOSI / MISO / CS" },
      { label: "常见拓扑", value: "一主多从", help: "通常每个从机一根 CS" },
      { label: "双工", value: "全双工", help: "MOSI 与 MISO 同时传输" },
      { label: "时钟模式", value: "Mode 0～3", help: "由 CPOL / CPHA 组合" },
    ],
    pins: [
      { name: "SCLK / SCK", role: "主机输出串行时钟", direction: "主 → 从", must: true },
      { name: "MOSI", role: "Master Out, Slave In", direction: "主 → 从", must: true },
      { name: "MISO", role: "Master In, Slave Out", direction: "从 → 主", must: true },
      { name: "CS / SS", role: "选中目标从机，常见低有效", direction: "主 → 从", must: true },
    ],
    signals: [
      { name: "CS̅", note: "低电平期间从机被选中", points: [{t:0,v:1},{t:7,v:0},{t:93,v:1},{t:100,v:1}] },
      { name: "SCLK", note: "Mode 0：空闲为低；每格中心的上升沿采样", points: clockPoints(12, 88, 8, 0), levels: { high: "H", low: "L" } },
      { name: "MOSI", note: "0xA6 = 1010 0110，MSB first；在下降沿更新", points: bitPoints(12, 88, [1,0,1,0,0,1,1,0], 0, 0), color: "#3467c9", levels: { high: "1", low: "0" } },
      { name: "MISO", note: "0x3C = 0011 1100，MSB first；在下降沿更新", points: bitPoints(12, 88, [0,0,1,1,1,1,0,0], 0, 0), color: "#7a5bd8", levels: { high: "1", low: "0" } },
      { name: "采样沿", note: "8 个标记分别落在 8 个 SCLK 上升沿", markers: bitCenterMarkers(12, 88, ["b7", "b6", "b5", "b4", "b3", "b2", "b1", "b0"]) },
      { name: "解码", note: "同一组 8 个时钟同时完成收与发", bus: [
        { start: 7, end: 12, label: "选中", tone: "amber" },
        { start: 12, end: 88, label: "MOSI 0xA6 ⇄ MISO 0x3C", tone: "blue" },
        { start: 88, end: 93, label: "保持", tone: "amber" },
        { start: 93, end: 100, label: "释放", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "CS 有效", start: 0, end: 12, title: "先用片选告诉从机：这次在和你说话", detail: "多数器件 CS 低有效，但要以数据手册为准。CS 还常用于重置器件内部的位计数。" },
      { label: "移位", start: 12, end: 50, title: "每个时钟周期移动一位", detail: "发送端在一个边沿更新数据，接收端在另一个边沿采样。具体边沿由 CPOL/CPHA 决定。" },
      { label: "同步交换", start: 50, end: 88, title: "MOSI 和 MISO 同时工作", detail: "即使你只想读，从机也需要时钟；主机通常发送 dummy byte 来产生时钟。" },
      { label: "CS 释放", start: 88, end: 100, title: "片选失效，事务结束", detail: "有的器件要求一帧期间 CS 始终保持有效，有的允许字节之间抬高；必须查看器件时序要求。" },
    ],
    frameTitle: "SPI 没有统一帧格式，这是它灵活也容易出错的地方",
    frame: [
      { label: "CS ACTIVE", bits: "器件定义", detail: "常见为拉低开始事务", tone: "amber", weight: 1.5 },
      { label: "COMMAND", bits: "可选", detail: "读写命令由具体芯片定义", tone: "violet", weight: 2 },
      { label: "ADDRESS", bits: "可选", detail: "寄存器或存储地址", tone: "teal", weight: 2 },
      { label: "DATA", bits: "N bits", detail: "8、16 或任意长度均可能", tone: "blue", weight: 5 },
      { label: "CS INACTIVE", bits: "结束", detail: "提交或结束本次事务", tone: "amber", weight: 1.5 },
    ],
    steps: [
      { title: "先装入器件参数", detail: "主机按从设备手册配置 CPOL、CPHA、位序、字长和不超过上限的 SCLK。" },
      { title: "主机选择从机", detail: "把目标器件的 CS 置为有效，等待满足 CS 建立时间；其他从机的 MISO 应保持高阻。" },
      { title: "主机产生 SCLK", detail: "CPOL 决定空闲电平，CPHA 决定在第一个还是第二个边沿采样。" },
      { title: "双方同步移位", detail: "MOSI 与 MISO 可同时传输；位序通常可配置，很多芯片默认 MSB first。" },
      { title: "完整结束后释放 CS", detail: "满足最后边沿到 CS 的保持时间后结束事务。SPI 自身没有 ACK，结果通常靠读回或状态位确认。" },
    ],
    rules: ["主从必须使用相同的 CPOL、CPHA 与位序", "每个从机通常需要独立 CS", "MISO 未被选中时应为高阻", "允许的 SCLK 频率由走线与器件时序决定"],
    pitfalls: ["Mode 0～3 配错，数据会整体错位", "忽略 CS 建立/保持时间", "多个从机同时驱动 MISO", "以为 SPI 自带地址、ACK 或统一命令"],
    useCases: ["Flash 存储器", "显示屏", "高速 ADC / DAC", "板内传感器"],
    checklist: ["先确认 CS 极性", "再确认 CPOL / CPHA", "确认 MSB/LSB first", "核对最大时钟与 CS 时序", "用逻辑分析仪同时看四根线"],
    byteOrder: "config",
  },
  {
    id: "can",
    order: "04",
    name: "CAN",
    fullName: "控制器局域网络",
    kicker: "多节点广播，靠优先级无损仲裁",
    tagline: "像多人无线电：大家都能发言，编号更重要的消息先说，而且不会把消息撞坏。",
    summary: "CAN 是面向消息的多主总线。经典 CAN 支持 11 位基础帧与 29 位扩展帧、每帧最多 8 Byte；CAN FD 延续同一套仲裁思想，把载荷扩展到 64 Byte，并可在数据阶段切换到更高位率。控制器还在硬件中完成仲裁、CRC、ACK、错误计数和自动重发。",
    analogy: "多个节点可以同时开口。发送隐性位的节点若听到总线上是显性位，就主动退出；获胜者继续发送，因此仲裁阶段不会破坏最终消息。",
    timingBasis: "协议级严格仲裁片段 · 节点 A 发送标准 ID 0x123，节点 B 发送 0x12B。两者在第一个不同 ID 位相遇：A 发显性 0，B 发隐性 1；总线读回 0，因此 B 立即退出。下方完整帧另作结构说明。",
    accent: "#147f76",
    soft: "#e8f6f3",
    facts: [
      { label: "标识符", value: "11 / 29 bit", help: "内容标签，不是节点地址" },
      { label: "经典载荷", value: "0～8 Byte", help: "CRC-15，可有远程帧" },
      { label: "CAN FD 载荷", value: "0～64 Byte", help: "CRC-17/21，无远程帧" },
      { label: "总线访问", value: "多主广播", help: "显性 0 覆盖隐性 1" },
      { label: "物理连接", value: "差分主干", help: "CAN_H/L，两端各 120 Ω" },
    ],
    pins: [
      { name: "CAN_TX / CAN_RX", role: "控制器与收发器之间的逻辑信号", direction: "芯片内部侧", must: true },
      { name: "CAN_H", role: "差分总线高线", direction: "双向", must: true },
      { name: "CAN_L", role: "差分总线低线", direction: "双向", must: true },
      { name: "120 Ω 终端", role: "主干两端吸收反射", direction: "电气条件", must: true },
    ],
    signals: [
      { name: "节点 A", note: "SOF + 标准 ID 0x123：0 00100100011", points: bitPoints(canDataStart, canDataEnd, canBusBits, 1, 1), color: "#147f76", levels: { high: "1隐性", low: "0显性" } },
      { name: "节点 B", note: "SOF + ID 0x12B；输掉仲裁后停止驱动（保持隐性）", points: bitPoints(canDataStart, canDataEnd, [0, ...canIdB.slice(0, 8), 1, 1, 1], 1, 1), color: "#7a5bd8", levels: { high: "1隐性", low: "0显性" } },
      { name: "总线逻辑", note: "线与：任何节点发送显性 0，总线结果就是 0", points: bitPoints(canDataStart, canDataEnd, canBusBits, 1, 1), levels: { high: "1隐性", low: "0显性" } },
      { name: "CAN_H", note: "高速 CAN 典型值：显性约 3.5 V，隐性约 2.5 V", points: bitPoints(canDataStart, canDataEnd, canBusBits.map((bit) => bit === 0 ? 1 : 0.5), 0.5, 0.5), color: "#147f76", levels: { high: "≈3.5V", mid: "≈2.5V" } },
      { name: "CAN_L", note: "高速 CAN 典型值：显性约 1.5 V，隐性约 2.5 V", points: bitPoints(canDataStart, canDataEnd, canBusBits.map((bit) => bit === 0 ? 0 : 0.5), 0.5, 0.5), color: "#2878d0", levels: { mid: "≈2.5V", low: "≈1.5V" } },
      { name: "位值", note: "SOF 后紧跟获胜节点的 11 位标准标识符", bus: bitSlices(canDataStart, canDataEnd, canBusBits, "blue") },
      { name: "仲裁点", note: "节点 B 发送 1 却读回 0 的准确位单元", markers: [{ t: canDataStart + canBitWidth * 8.5, label: "B 退出" }] },
      { name: "字段", note: "本图只精确展开 SOF 和仲裁字段，不伪装成完整数据帧", bus: [
        { start: 0, end: canDataStart, label: "空闲", tone: "teal" },
        { start: canDataStart, end: canDataStart + canBitWidth, label: "SOF", tone: "amber" },
        { start: canDataStart + canBitWidth, end: canDataEnd, label: "ID 0x123（11 bit）", tone: "violet" },
        { start: canDataEnd, end: 100, label: "继续帧", tone: "blue" },
      ] },
    ],
    phases: [
      { label: "空闲与 SOF", start: 0, end: canDataStart + canBitWidth, title: "隐性空闲后，一个显性 0 宣告帧开始", detail: "两个节点几乎同时发送 SOF，并从同一个位边界开始逐位监听总线。" },
      { label: "共同前缀", start: canDataStart + canBitWidth, end: canDataStart + canBitWidth * 8, title: "两个 ID 的前 7 位完全相同", detail: "0x123 与 0x12B 都先发送 0010010，因此两节点此时看到的回读值都与自己发送值一致。" },
      { label: "仲裁判定", start: canDataStart + canBitWidth * 8, end: canDataStart + canBitWidth * 9, title: "A 的显性 0 覆盖 B 的隐性 1", detail: "B 在发送 1 时读到 0，确认自己没有最高优先级，于这一位结束后立即停止驱动；A 不受破坏地继续发送。" },
      { label: "A 继续", start: canDataStart + canBitWidth * 9, end: canDataEnd, title: "总线继续呈现获胜 ID 0x123", detail: "下方 CAN_H/CAN_L 与总线逻辑逐位对应：显性时两线分开，隐性时两线回到约 2.5 V。" },
      { label: "继续完整帧", start: canDataEnd, end: 100, title: "仲裁字段之后还有控制、数据、CRC、ACK 与 EOF", detail: "为保持每个位可读，本图到 11 位标识符结束；完整帧结构在下一节展示，不能把压缩字段误当成逐位波形。" },
    ],
    frameTitle: "CAN 2.0A 标准数据帧的字段摘要",
    frame: [
      { label: "SOF", bits: "1 bit", detail: "显性 0", tone: "amber", weight: 1 },
      { label: "ARBITRATION", bits: "11-bit ID + RTR", detail: "RTR=0 数据帧，RTR=1 远程帧", tone: "violet", weight: 4 },
      { label: "CONTROL", bits: "IDE + r0 + DLC", detail: "标准格式 IDE=0，DLC 编码 0～8 Byte", tone: "teal", weight: 2.4 },
      { label: "DATA", bits: "0～8 Byte", detail: "经典 CAN 数据字段", tone: "blue", weight: 5 },
      { label: "CRC", bits: "15 bit + delimiter", detail: "CRC 序列后还有 1 个隐性分隔位", tone: "teal", weight: 2.3 },
      { label: "ACK", bits: "slot + delimiter", detail: "正确接收者在 ACK slot 发送显性位", tone: "amber", weight: 1.8 },
      { label: "EOF", bits: "7 bit", detail: "7 个隐性位结束帧；之后才是 IFS", tone: "violet", weight: 1.5 },
    ],
    steps: [
      { title: "所有节点监听总线", detail: "总线空闲时，任何节点都可以开始发送，CAN 没有固定主机。" },
      { title: "同时发送并逐位监听", detail: "节点一边发一边读回总线，以便完成仲裁和错误检测。" },
      { title: "优先级高的帧继续", detail: "较小标识符包含更早出现的显性 0，因此赢得仲裁。失败节点稍后自动重试。" },
      { title: "所有节点校验并过滤", detail: "硬件检查 CRC、格式和位填充；应用根据 ID 决定是否使用数据。" },
      { title: "错误节点受约束", detail: "错误计数器会让持续故障节点从 error active 逐步进入 error passive，严重时 bus off。" },
    ],
    rules: ["显性 0 覆盖隐性 1，仲裁失败不是传输错误", "总线主干两端各放一个 120 Ω 终端，不能每个节点都放", "所有节点必须使用兼容的位率与采样点", "标识符表示消息内容，不是简单的设备地址"],
    pitfalls: ["把 CAN 2.0B 误解成更高速的 CAN", "把 ID 当成节点地址", "终端电阻数量或位置错误", "只看 ACK 就认为目标应用已经处理", "经典节点未静默却在总线上发送 CAN FD 帧"],
    useCases: ["汽车电子", "工业控制", "机器人", "医疗与电梯控制"],
    checklist: ["断电测 CAN_H 与 CAN_L 之间约 60 Ω（两个 120 Ω 并联）", "检查位率与采样点", "观察是否有 error frame", "确认 ID 优先级规划", "区分经典 CAN 与 CAN FD"],
    byteOrder: "msb",
  },
  {
    id: "rs232",
    order: "05",
    name: "RS-232",
    fullName: "单端串行电气接口标准",
    kicker: "它规定电压和接口，不负责定义你的数据含义",
    tagline: "UART 负责句子格式，RS-232 像扩音器和线缆标准。",
    summary: "RS-232 主要规定单端电压、信号方向和连接方式。它经常承载 UART 帧，但需要专用收发器把 MCU 的 3.3 V/5 V 逻辑电平转换成正负电压。",
    analogy: "UART 把字节排成句子；RS-232 收发器把这句话翻译成适合在线缆上传输的“更大、而且极性相反”的电压。",
    timingBasis: "逐位严格映射示例 · 同一个 8N1 字节 0x4D 同时画出 MCU UART 侧和 RS-232 线缆侧。两行字段边界完全一致，线缆侧只做电平放大与极性反相；纵向电压幅度为典型含义而非精密比例。",
    accent: "#5269b2",
    soft: "#eef0f9",
    facts: [
      { label: "它是什么", value: "电气标准", help: "不是完整消息协议" },
      { label: "信号方式", value: "单端", help: "相对 GND 测量" },
      { label: "常见拓扑", value: "点对点", help: "DTE 与 DCE" },
      { label: "双工", value: "全双工", help: "TXD 与 RXD 分开" },
      { label: "逻辑极性", value: "与 TTL 相反", help: "负电压通常表示逻辑 1" },
    ],
    pins: [
      { name: "TXD", role: "发送数据", direction: "输出", must: true },
      { name: "RXD", role: "接收数据", direction: "输入", must: true },
      { name: "GND", role: "单端信号参考", direction: "参考", must: true },
      { name: "RTS/CTS 等", role: "可选流控和调制解调控制", direction: "控制", must: false },
    ],
    signals: [
      { name: "UART", note: "MCU 侧：0/3.3 V 逻辑，发送 0x4D（LSB first）", points: bitPoints(rs232DataStart, rs232DataEnd, rs232Bits, 1, 1), color: "#2878d0", levels: { high: "1 / 3.3V", low: "0 / 0V" } },
      { name: "RS-232", note: "线缆侧：逻辑 1 为负电压，逻辑 0 为正电压", points: bitPoints(rs232DataStart, rs232DataEnd, rs232Bits.map((bit) => 1 - bit), 0, 0), color: "#5269b2", levels: { high: "0 / +V", low: "1 / −V" } },
      { name: "采样点", note: "位中心与 UART 完全相同，极性变化不改变波特率", markers: bitCenterMarkers(rs232DataStart, rs232DataEnd, ["S", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "STOP"]) },
      { name: "含义", note: "START、8 个数据位和 STOP 都使用同一组位边界", bus: [
        { start: 0, end: rs232DataStart, label: "MARK / 空闲", tone: "teal" },
        { start: rs232DataStart, end: rs232DataStart + rs232BitWidth, label: "START", tone: "amber" },
        { start: rs232DataStart + rs232BitWidth, end: rs232DataStart + rs232BitWidth * 9, label: "DATA 0x4D", tone: "blue" },
        { start: rs232DataStart + rs232BitWidth * 9, end: rs232DataEnd, label: "STOP", tone: "teal" },
        { start: rs232DataEnd, end: 100, label: "MARK", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "MARK 空闲", start: 0, end: rs232DataStart, title: "空闲逻辑 1 在线缆侧表现为负电压", detail: "MCU UART 侧保持高电平；经过收发器后，RS-232 TXD 处于负电压 MARK 状态。MCU 引脚不能直接连接 RS-232。" },
      { label: "起始位", start: rs232DataStart, end: rs232DataStart + rs232BitWidth, title: "一个完整位宽的逻辑 0 开始帧", detail: "UART 侧拉低，RS-232 侧同步翻到正电压。上下两条波形在同一时刻改变，只是极性相反。" },
      { label: "8 个数据位", start: rs232DataStart + rs232BitWidth, end: rs232DataStart + rs232BitWidth * 9, title: "0x4D 按 D0 到 D7 依次传输", detail: "线上逻辑顺序为 1、0、1、1、0、0、1、0；收发器不会改变顺序或位宽。" },
      { label: "停止位", start: rs232DataStart + rs232BitWidth * 9, end: rs232DataEnd, title: "逻辑 1 维持一个完整位宽", detail: "UART 侧为高，RS-232 侧为负电压。若此处不能正确回到 MARK，接收端会报告帧错误。" },
      { label: "回到空闲", start: rs232DataEnd, end: 100, title: "停止位之后继续保持 MARK", detail: "下一帧到来前线路可无限期保持空闲；RTS、CTS 等控制线属于额外信号，不改变这条数据位流。" },
    ],
    frameTitle: "从 MCU 到线缆：两层不要混在一起",
    frame: [
      { label: "UART 控制器", bits: "帧格式", detail: "START / DATA / PARITY / STOP", tone: "blue", weight: 3 },
      { label: "RS-232 收发器", bits: "电平转换", detail: "放大并反相到正负电压", tone: "violet", weight: 3 },
      { label: "连接器与线缆", bits: "TXD / RXD / GND", detail: "单端、点对点", tone: "teal", weight: 3 },
      { label: "对端收发器", bits: "恢复逻辑电平", detail: "再交给对端 UART", tone: "amber", weight: 3 },
    ],
    steps: [
      { title: "UART 生成逻辑帧", detail: "例如 9600 8N1，MCU TX 引脚输出 0 V 与 3.3 V。" },
      { title: "收发器转换电压", detail: "MAX232 一类器件将逻辑电平转换为符合 RS-232 接收范围的正负电压。" },
      { title: "单端信号沿线缆传播", detail: "接收端相对 GND 判断电压，因此距离和抗共模干扰能力弱于差分接口。" },
      { title: "对端恢复并交给 UART", detail: "真正的应用消息内容仍由设备厂商协议决定。" },
    ],
    rules: ["必须区分 MCU TTL/CMOS UART 与真正 RS-232", "TXD 接对端 RXD，RXD 接对端 TXD", "DTE 与 DCE 的针脚方向不同", "线长和速率应按设备与线缆条件保守设计"],
    pitfalls: ["把 DB9 线直接接 MCU UART", "忽略公头/母头与 DTE/DCE 差异", "只接 TX/RX 却忘记 GND", "期待 RS-232 自带地址或校验"],
    useCases: ["老式 PC 串口", "工控设备维护口", "仪器仪表", "调制解调器接口"],
    checklist: ["先测量是否存在负电压", "确认双方是 DTE 还是 DCE", "核对直连线或交叉线", "确认是否需要 RTS/CTS", "最后再检查 UART 参数"],
    byteOrder: "lsb",
  },
  {
    id: "rs485",
    order: "06",
    name: "RS-485",
    fullName: "差分多点串行电气接口标准",
    kicker: "适合更远、更吵的环境，但帧格式要由上层协议决定",
    tagline: "两根线一正一反地传递差值，噪声同时落在两根线上时会被抵消。",
    summary: "RS-485 规定差分驱动和接收特性，可构成多点总线。最常见是两线半双工：多个节点共享一对 A/B 线，发送前必须打开驱动，发送后及时释放。",
    analogy: "接收器不关心两根线各自有多高，而看它们谁比谁高。外界噪声若同时抬高两根线，差值变化较小。",
    timingBasis: "逐位严格映射示例 · DE 包住一个完整 UART 8N1 字节 0x55；START、D0…D7、STOP 与 A/B 差分变化共用同一时间轴。DE 建立/保持区仅表示先后关系，具体时间必须查收发器手册。",
    accent: "#148b74",
    soft: "#e9f7f2",
    facts: [
      { label: "它是什么", value: "电气标准", help: "地址和 CRC 由上层定义" },
      { label: "信号方式", value: "差分", help: "比较 A/B 电压差" },
      { label: "常见拓扑", value: "多点总线", help: "主干两端终端" },
      { label: "常见双工", value: "两线半双工", help: "四线也可全双工" },
      { label: "常见上层", value: "Modbus RTU", help: "但两者不是同义词" },
    ],
    pins: [
      { name: "A / B", role: "一对差分数据线；命名需核对数据手册", direction: "双向", must: true },
      { name: "DE", role: "Driver Enable，控制是否驱动总线", direction: "MCU → 收发器", must: true },
      { name: "RE̅", role: "Receiver Enable，常与 DE 联动", direction: "MCU → 收发器", must: false },
      { name: "GND / COM", role: "限制节点间共模电压", direction: "参考", must: false },
    ],
    signals: [
      { name: "DE", note: "先使能，再发送；完整 STOP 离开后再关闭", points: [{t:0,v:0},{t:8,v:1},{t:92,v:0},{t:100,v:0}], color: "#d48724", levels: { high: "使能", low: "高阻" } },
      { name: "DI / UART", note: "收发器输入：0x55，8N1，LSB first", points: bitPoints(rs485DataStart, rs485DataEnd, rs485Bits, 1, 1), color: "#6e7f82", levels: { high: "1", low: "0" } },
      { name: "A", note: "本图采用 A>B 表示逻辑 1；厂商命名仍须查手册", points: drivenBitPoints(rs485DataStart, rs485DataEnd, rs485Bits, 0.5, 92, 0.5), color: "#148b74", levels: { high: "A 高", mid: "释放", low: "A 低" } },
      { name: "B", note: "与 A 反向：A−B 的正负决定接收逻辑", points: drivenBitPoints(rs485DataStart, rs485DataEnd, rs485Bits.map((bit) => 1 - bit), 0.5, 92, 0.5), color: "#2878d0", levels: { high: "B 高", mid: "释放", low: "B 低" } },
      { name: "采样点", note: "10 个等宽位单元的中心", markers: bitCenterMarkers(rs485DataStart, rs485DataEnd, ["S", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "STOP"]) },
      { name: "总线状态", note: "字段来自 UART；RS-485 本身不定义帧结构", bus: [
        { start: 0, end: 8, label: "空闲", tone: "teal" },
        { start: 8, end: rs485DataStart, label: "DE 建立", tone: "amber" },
        { start: rs485DataStart, end: rs485DataStart + rs485BitWidth, label: "START", tone: "amber" },
        { start: rs485DataStart + rs485BitWidth, end: rs485DataStart + rs485BitWidth * 9, label: "DATA 0x55", tone: "blue" },
        { start: rs485DataStart + rs485BitWidth * 9, end: rs485DataEnd, label: "STOP", tone: "teal" },
        { start: rs485DataEnd, end: 92, label: "DE 保持", tone: "amber" },
        { start: 92, end: 100, label: "高阻 / 静默", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "空闲偏置", start: 0, end: 8, title: "没人发送时，总线也需要稳定状态", detail: "偏置电阻或带 fail-safe 的接收器避免空闲总线漂浮。偏置只应由合适的位置提供。" },
      { label: "使能驱动", start: 8, end: rs485DataStart, title: "半双工发送前先打开 DE", detail: "图中先留出一段 DE 建立区，再开始 START。多节点系统必须保证此时只有获准节点驱动总线。" },
      { label: "完整 8N1", start: rs485DataStart, end: rs485DataEnd, title: "A/B 与 UART 的 10 个位单元逐位对齐", detail: "START=0，数据 0x55 按 1、0、1、0、1、0、1、0 发送，STOP=1；本图采用 A>B 表示逻辑 1。" },
      { label: "发送完成", start: rs485DataEnd, end: 92, title: "先让整个 STOP 位发送完，再关闭 DE", detail: "不能只等待发送数据寄存器空；要等待移位寄存器也为空。黄色区表示收发器所需保持时间，数值以芯片手册为准。" },
      { label: "释放与静默", start: 92, end: 100, title: "驱动器进入高阻，总线交还其他节点", detail: "上层协议可能继续要求帧间静默，例如 Modbus RTU 的字符间隔；那不是 RS-485 电气标准自身的帧规则。" },
    ],
    frameTitle: "RS-485 负责“怎么传电压”，上层协议负责“说什么”",
    frame: [
      { label: "应用消息", bits: "地址 / 功能 / 数据", detail: "例如 Modbus RTU 或自定义协议", tone: "violet", weight: 3 },
      { label: "UART 帧", bits: "起始 / 数据 / 停止", detail: "把每个字节串行化", tone: "blue", weight: 3 },
      { label: "RS-485 收发器", bits: "差分转换", detail: "DE 控制驱动方向", tone: "teal", weight: 3 },
      { label: "双绞线总线", bits: "A / B", detail: "两端终端、多点连接", tone: "amber", weight: 3 },
    ],
    steps: [
      { title: "上层协议准备消息", detail: "地址、命令、长度和 CRC 都不是 RS-485 自带的。" },
      { title: "MCU 打开 DE", detail: "半双工收发器从高阻状态切换为驱动状态。" },
      { title: "UART 位流变成差分电压", detail: "A/B 电压一升一降，接收端根据差值恢复 0 和 1。" },
      { title: "等待发送完成并释放", detail: "不要只等发送数据寄存器空，要等最后一个停止位离开移位寄存器。" },
      { title: "其他节点获得总线", detail: "谁在何时发送由主从轮询、令牌或其他上层规则决定。" },
    ],
    rules: ["使用总线型主干，避免星形长支线", "仅在主干物理两端放终端电阻", "A/B 命名并不总能直接等同 +/−，必须看手册", "半双工方向控制要等最后一位真正发送完成"],
    pitfalls: ["把 RS-485 与 Modbus 当成同一个协议", "每个节点都装 120 Ω 终端", "A/B 接反且只相信丝印名称", "关闭 DE 太早或太晚", "忽略节点间共模电压范围"],
    useCases: ["楼宇自动化", "PLC 与仪表", "长线传感器", "舞台灯光 DMX"],
    checklist: ["断电检查终端与拓扑", "核对 A/B 极性和参考地", "观察 DE 与最后一个停止位", "确认偏置只在合适位置存在", "再解析上层地址与 CRC"],
    byteOrder: "lsb",
  },
];

const quizQuestions = [
  { q: "UART 为什么没有时钟线也能接收？", options: ["接收方猜测", "双方预先约定波特率，接收方从起始位开始计时", "每个字节都带时间戳"], answer: 1, explain: "UART 的“异步”不是没有时序，而是双方各自用本地时钟并约定相同波特率。" },
  { q: "I²C 中 ACK 出现在哪里？", options: ["每 8 位后的第 9 个时钟", "START 之前", "只有 STOP 之后"], answer: 0, explain: "发送方在第 9 拍释放 SDA，接收方拉低表示 ACK。" },
  { q: "SPI 的 CPOL / CPHA 配错最可能怎样？", options: ["自动协商成功", "采样边沿不对，数据错位或不稳定", "只会让速度变慢"], answer: 1, explain: "SPI 没有自动协商，主从必须预先配置相同模式。" },
  { q: "两个 CAN 节点同时发送，谁优先？", options: ["ID 数值更小的帧", "ID 数值更大的帧", "随机选择"], answer: 0, explain: "显性 0 覆盖隐性 1，因此较小 ID 通常具有更高优先级。" },
  { q: "MCU 的 3.3 V UART 能直接接真正的 RS-232 吗？", options: ["可以", "不可以，需要 RS-232 收发器转换正负电压", "只需串一个电阻"], answer: 1, explain: "RS-232 的电压范围和逻辑极性都与 MCU UART 引脚不同。" },
  { q: "RS-485 自带设备地址和 CRC 吗？", options: ["自带", "不带，需要 Modbus RTU 等上层协议定义", "只有地址，没有 CRC"], answer: 1, explain: "RS-485 是电气层标准，并不规定消息帧。" },
];

const glossary = [
  ["bit / 位", "只有 0 或 1 的最小数字信息单位。"],
  ["byte / 字节", "通常由 8 个 bit 组成，例如 0xA3。"],
  ["frame / 帧", "一次可识别的完整传输单元，可能包含起始、地址、数据和校验。"],
  ["baud / 波特率", "每秒传输多少个符号。普通二值 UART 中常与 bit/s 数值相同。"],
  ["MSB / LSB", "最高有效位 / 最低有效位；“first”说明哪一端先发。"],
  ["clock / 时钟", "告诉接收方何时移动或读取一位数据的节奏信号。"],
  ["ACK / 确认", "接收方对“已经收到”的回应；不同协议含义和实现不同。"],
  ["CRC", "根据整段数据计算的校验值，能检测多种传输错误。"],
  ["差分信号", "接收器判断两根线的电压差，通常比单端信号更抗共模干扰。"],
  ["上拉电阻", "在无人拉低时把线路带回高电平，I²C 的 SCL/SDA 必需。"],
  ["终端电阻", "放在高速长线主干末端，用来减小信号反射。"],
  ["高阻态", "输出端像“断开”，不主动驱动高或低，便于多设备共享线路。"],
  ["CPOL", "SPI 时钟极性：决定 SCLK 在空闲期间保持低电平还是高电平。"],
  ["CPHA", "SPI 时钟相位：决定在第一个还是第二个 SCLK 边沿采样数据。"],
  ["dummy byte", "为了继续产生时钟而发送的占位字节；常见于 SPI 读操作。"],
  ["RTR / RRS", "经典 CAN 用 RTR 区分数据帧与远程帧；CAN FD 不支持远程帧，对应位置改为固定显性的 RRS。"],
  ["IDE / FDF", "CAN 中 IDE 区分 11/29 位标识符格式；CAN FD 中 FDF 用来区分经典帧与 FD 帧。"],
  ["BRS / ESI", "CAN FD 的位率切换位 / 错误状态指示位；BRS 可启用更快数据位率，ESI 报告发送节点错误状态。"],
];

function levelTop(value: number) {
  if (value >= 0.75) return 17;
  if (value <= 0.25) return 72;
  return 45;
}

function WaveSignal({ signal }: { signal: Signal }) {
  const levelEntries = signal.levels ? [
    ["high", signal.levels.high],
    ["mid", signal.levels.mid],
    ["low", signal.levels.low],
  ].filter((entry): entry is [string, string] => Boolean(entry[1])) : [];

  return (
    <div className="wave-row">
      <div className="wave-label"><strong>{signal.name}</strong><span>{signal.note}</span></div>
      <div className="wave-plot">
        {signal.points?.map((point, index) => {
          const next = signal.points?.[index + 1];
          if (!next) return null;
          return <span key={`h-${index}`} className="wave-horizontal" style={{ left: `${point.t}%`, width: `${next.t - point.t}%`, top: `${levelTop(point.v)}%`, background: signal.color }} />;
        })}
        {signal.points?.map((point, index) => {
          const previous = signal.points?.[index - 1];
          if (!previous || previous.v === point.v) return null;
          const first = levelTop(previous.v);
          const second = levelTop(point.v);
          return <span key={`v-${index}`} className="wave-vertical" style={{ left: `${point.t}%`, top: `${Math.min(first, second)}%`, height: `${Math.abs(first - second)}%`, background: signal.color }} />;
        })}
        {signal.markers?.map((marker, index) => (
          <span key={`${marker.label}-${index}`} className={`wave-marker ${marker.kind ?? "sample"}`} style={{ left: `${marker.t}%` }} title={`${marker.kind === "shift" ? "更新" : "采样"}：${marker.label}`}>
            <i>{marker.label}</i>
          </span>
        ))}
        {signal.bus?.map((slice, index) => (
          <span key={`${slice.label}-${index}`} className={`bus-slice tone-${slice.tone ?? "blue"}`} style={{ left: `${slice.start}%`, width: `${slice.end - slice.start}%` }} title={slice.label}>
            {slice.label}
          </span>
        ))}
        {levelEntries.map(([position, label]) => <span key={position} className={`wave-level-label ${position}`}>{label}</span>)}
      </div>
    </div>
  );
}

function TimingDiagram({ protocol }: { protocol: Protocol }) {
  const [activeStep, setActiveStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const phase = protocol.phases[activeStep];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setActiveStep((current) => (current + 1) % protocol.phases.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [playing, protocol.phases.length]);

  return (
    <section className="timing-card" aria-labelledby={`${protocol.id}-timing-title`}>
      <div className="section-heading timing-heading">
        <div>
          <span className="section-index">02 · 可视化时序</span>
          <h3 id={`${protocol.id}-timing-title`}>沿着时间轴，一步一步看</h3>
          <p>{protocol.timingBasis}</p>
          <div className="timing-scope"><strong>读图范围</strong><span>横向事件与位边界按本例严格对齐；纵向高度用于区分逻辑或典型状态，不替代具体器件的电压与纳秒参数。</span></div>
        </div>
        <div className="player-controls" aria-label="时序播放控制">
          <button type="button" onClick={() => setActiveStep((activeStep - 1 + protocol.phases.length) % protocol.phases.length)} aria-label="上一步">←</button>
          <button type="button" className="play-button" onClick={() => setPlaying(!playing)}>{playing ? "暂停" : "播放"}</button>
          <button type="button" onClick={() => setActiveStep((activeStep + 1) % protocol.phases.length)} aria-label="下一步">→</button>
        </div>
      </div>
      <div className="phase-tabs" role="tablist" aria-label={`${protocol.name} 时序阶段`}>
        {protocol.phases.map((item, index) => (
          <button key={item.label} type="button" className={index === activeStep ? "active" : ""} onClick={() => { setActiveStep(index); setPlaying(false); }} role="tab" aria-selected={index === activeStep}>
            <span>{String(index + 1).padStart(2, "0")}</span>{item.label}
          </button>
        ))}
      </div>
      <div className="wave-scroll">
        <div className="wave-stage" style={{ "--protocol-accent": protocol.accent } as CSSProperties}>
          <div className="time-ruler"><span>归一化时间 →</span><i>0%</i><i>25%</i><i>50%</i><i>75%</i><i>100%</i></div>
          <div className="wave-overlay" aria-hidden="true"><span style={{ left: `${phase.start}%`, width: `${phase.end - phase.start}%` }} /></div>
          {protocol.signals.map((signal) => <WaveSignal key={signal.name} signal={signal} />)}
        </div>
      </div>
      <div className="phase-explanation" aria-live="polite">
        <span className="phase-number">{String(activeStep + 1).padStart(2, "0")}</span>
        <div><strong>{phase.title}</strong><p>{phase.detail}</p></div>
      </div>
    </section>
  );
}

function SpiModeLab() {
  const [modeId, setModeId] = useState<SpiModeId>(0);
  const mode = spiModes.find((item) => item.id === modeId) ?? spiModes[0];
  const sampleOffset = mode.cpha === 0 ? 0.25 : 0.75;
  const shiftOffset = mode.cpha === 0 ? 0.75 : 0.25;
  const signals: Signal[] = [
    { name: "CS̅", note: "低有效；先选中器件，再开始时钟", points: [{ t: 0, v: 1 }, { t: 7, v: 0 }, { t: 93, v: 1 }, { t: 100, v: 1 }], levels: { high: "未选中", low: "选中" } },
    { name: "SCLK", note: `Mode ${mode.id}：空闲${mode.idle}，第一边沿是${mode.leading}`, points: spiModeClockPoints(spiLabStart, spiLabEnd, 8, mode.cpol), levels: { high: "H", low: "L" } },
    { name: "MOSI", note: `发送 0xA6；CPHA=${mode.cpha} 决定首位何时出现`, points: spiModeDataPoints(spiLabStart, spiLabEnd, spiLabBits, mode.cpha, 93, 0), color: "#3467c9", levels: { high: "1", low: "0" } },
    { name: "采样沿", note: `接收器在${mode.sample}读取稳定的数据`, markers: spiLabBits.map((_, index) => ({ t: spiLabStart + spiLabBitWidth * (index + sampleOffset), label: `b${7 - index}`, kind: "sample" as const })) },
    { name: "更新沿", note: `发送器通常在${mode.shift}切换到下一位`, markers: spiLabBits.map((_, index) => ({ t: spiLabStart + spiLabBitWidth * (index + shiftOffset), label: "换", kind: "shift" as const })) },
    { name: "位周期", note: "每个时钟周期采样一位；此处 MSB first", bus: spiLabBits.map((bit, index) => ({
      start: spiLabStart + spiLabBitWidth * index,
      end: spiLabStart + spiLabBitWidth * (index + 1),
      label: `b${7 - index}=${bit}`,
      tone: index < 4 ? "blue" : "violet",
    })) },
  ];

  return (
    <section className="lesson-block spi-deep-dive" aria-labelledby="spi-modes-title">
      <div className="section-heading">
        <span className="section-index">SPI 专题 · 四种时钟模式</span>
        <h3 id="spi-modes-title">CPOL 决定“时钟停在哪里”，CPHA 决定“第几条边沿读数据”</h3>
        <p>不要把某个模式死记成某一条绝对边沿。先找到空闲电平，再从 CS 有效后依次判断第一边沿和第二边沿，四种模式就不会混。</p>
      </div>

      <div className="spi-concept-grid">
        <article>
          <span>01 · CPOL / 时钟极性</span>
          <strong>只回答 SCLK 空闲时是低还是高</strong>
          <p>CPOL=0 时 SCLK 空闲为低；CPOL=1 时空闲为高。它还间接决定第一边沿是上升还是下降。</p>
        </article>
        <article>
          <span>02 · CPHA / 时钟相位</span>
          <strong>只回答在第一还是第二边沿采样</strong>
          <p>CPHA=0 在第一边沿采样，首位必须提前准备；CPHA=1 在第一边沿更新，在第二边沿采样。</p>
        </article>
        <article>
          <span>03 · 领先沿与尾随沿</span>
          <strong>它们是相对空闲状态定义的</strong>
          <p>领先沿是 SCLK 第一次离开空闲电平；尾随沿是它回到空闲电平。这样描述比只说上升沿更可靠。</p>
        </article>
      </div>

      <div className="spi-mode-picker" role="tablist" aria-label="选择 SPI 时钟模式">
        {spiModes.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={modeId === item.id}
            aria-controls="spi-mode-panel"
            className={modeId === item.id ? "active" : ""}
            onClick={() => setModeId(item.id)}
          >
            <span>MODE</span><strong>{item.id}</strong><small>CPOL {item.cpol} · CPHA {item.cpha}</small>
          </button>
        ))}
      </div>

      <div id="spi-mode-panel" className="spi-mode-panel" role="tabpanel">
        <div className="spi-mode-summary">
          <div><span>SCLK 空闲</span><strong>{mode.idle}电平</strong><small>CPOL = {mode.cpol}</small></div>
          <div><span>第一边沿</span><strong>{mode.leading}</strong><small>leading edge</small></div>
          <div><span>采样数据</span><strong>{mode.sample}</strong><small>CPHA = {mode.cpha}</small></div>
          <div><span>更新数据</span><strong>{mode.shift}</strong><small>与采样沿相反</small></div>
        </div>

        <div className="spi-wave-head">
          <div><span>当前：SPI Mode {mode.id}</span><strong>{mode.rhythm}</strong></div>
          <p>蓝色圆点表示接收器读取数据；橙色圆点表示发送器切换下一位。</p>
        </div>
        <div className="wave-scroll spi-mode-wave">
          <div className="wave-stage">
            <div className="time-ruler"><span>归一化时间 →</span><i>0%</i><i>25%</i><i>50%</i><i>75%</i><i>100%</i></div>
            {signals.map((signal) => <WaveSignal key={signal.name} signal={signal} />)}
          </div>
        </div>
        <div className="spi-edge-legend" aria-label="边沿图例">
          <span><i className="sample" />采样沿：此刻读取 MOSI / MISO</span>
          <span><i className="shift" />更新沿：此刻推出下一位</span>
          <span><i className="stable" />采样沿前后必须满足建立与保持时间</span>
        </div>

        <div className="spi-mode-reading">
          <div>
            <span className="section-index">四步读懂任意 SPI 时序图</span>
            <ol>
              <li><span>1</span><p><strong>先看 CS 未有效时的 SCLK</strong>：低就是 CPOL=0，高就是 CPOL=1。</p></li>
              <li><span>2</span><p><strong>从 CS 有效后数边沿</strong>：第一次离开空闲值叫第一边沿，下一次回到空闲值叫第二边沿。</p></li>
              <li><span>3</span><p><strong>看数据在哪条边沿被读取</strong>：第一边沿采样就是 CPHA=0，第二边沿采样就是 CPHA=1。</p></li>
              <li><span>4</span><p><strong>最后核对位序</strong>：模式只决定边沿，不决定 MSB first、LSB first、字长或命令格式。</p></li>
            </ol>
          </div>
          <aside>
            <span>本模式第一位</span>
            <strong>{mode.firstBit}</strong>
            <p>常见模式号可记为 <b>Mode = 2 × CPOL + CPHA</b>，但配置时仍应以从设备数据手册的时序图为准。</p>
          </aside>
        </div>
      </div>

      <div className="spi-mode-table-wrap">
        <div><span className="section-index">一张表横向比较</span><h4>四种模式真正不同在哪里</h4></div>
        <div className="spi-table-scroll">
          <table>
            <thead><tr><th>模式</th><th>CPOL</th><th>SCLK 空闲</th><th>CPHA</th><th>第一边沿</th><th>第二边沿</th><th>采样</th><th>更新 / 移位</th></tr></thead>
            <tbody>
              {spiModes.map((item) => <tr key={item.id} className={item.id === modeId ? "active" : ""}>
                <th>Mode {item.id}</th><td>{item.cpol}</td><td>{item.idle}</td><td>{item.cpha}</td><td>{item.leading}</td><td>{item.trailing}</td><td>{item.sample}</td><td>{item.shift}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </div>

      <div className="spi-variant-callout">
        <div><span className="section-index">名字都叫“模式”，其实不是一回事</span><h4>不要把时钟模式、接线方式和数据线宽度混在一起</h4></div>
        <div>
          <article><strong>Mode 0～3</strong><p>只描述 CPOL / CPHA，也就是 SCLK 空闲电平与采样边沿。</p></article>
          <article><strong>3-wire / 4-wire</strong><p>描述接线。3-wire 常把输入和输出合并成一根双向数据线，不等于 SPI Mode 3。</p></article>
          <article><strong>Single / Dual / Quad / Octal</strong><p>描述每拍并行传几位，常用于 Flash；它们不是 CPOL / CPHA 的扩展编号。</p></article>
          <article><strong>独立片选 / Daisy-chain</strong><p>描述多器件拓扑。菊花链需要器件明确支持，并会增加总时钟数和传播延迟。</p></article>
        </div>
      </div>

      <div className="spi-transfer-examples">
        <article>
          <span>典型写寄存器</span><h4>主机在 MOSI 连续发命令、地址和数据</h4>
          <div className="spi-flow"><b>CS↓</b><i>→</i><b>写命令</b><i>→</i><b>寄存器地址</b><i>→</i><b>数据</b><i>→</i><b>CS↑</b></div>
          <p>MISO 同时仍会返回位，但这些位可能没有意义。是否需要命令位、地址位以及一次写几个字节，完全由具体芯片定义。</p>
        </article>
        <article>
          <span>典型读寄存器</span><h4>想接收数据，也必须继续发送以产生时钟</h4>
          <div className="spi-flow"><b>CS↓</b><i>→</i><b>读命令 / 地址</b><i>→</i><b>Dummy</b><i>⇄</i><b>MISO 数据</b><i>→</i><b>CS↑</b></div>
          <p>主机常发送 0x00 或 0xFF 作为 dummy byte，目的不是把这个值交给从机，而是制造 SCLK，让从机把响应移出来。需要丢弃几个接收字节要看器件协议。</p>
        </article>
      </div>

      <div className="spi-datasheet-area">
        <div className="spi-datasheet-checklist">
          <span className="section-index">不能只确认 Mode</span>
          <h4>接一个新 SPI 芯片，数据手册至少核对这八项</h4>
          <ol>
            <li><span>01</span><p><strong>CPOL / CPHA</strong>：主机必须匹配从机支持的模式。</p></li>
            <li><span>02</span><p><strong>位序与字长</strong>：MSB/LSB first，8、16、24 或其他位数。</p></li>
            <li><span>03</span><p><strong>SCLK 范围</strong>：最大频率，有些 ADC 还规定最小频率或占空比。</p></li>
            <li><span>04</span><p><strong>数据建立 / 保持</strong>：采样沿前后，输入数据必须稳定多久。</p></li>
            <li><span>05</span><p><strong>MISO 输出延迟</strong>：从 SCLK 边沿到从机输出真正有效需要多久。</p></li>
            <li><span>06</span><p><strong>CS 建立 / 保持 / 高电平间隔</strong>：CS 与首尾时钟、两帧之间的最短间隔。</p></li>
            <li><span>07</span><p><strong>事务格式</strong>：命令、地址、dummy 周期、读写方向位和 burst 规则。</p></li>
            <li><span>08</span><p><strong>电气与共享总线</strong>：电压兼容、MISO 何时高阻、是否允许多个 CS 同时有效。</p></li>
          </ol>
        </div>
        <div className="spi-timing-terms">
          <span className="section-index">手册参数翻译</span>
          <h4>常见时序缩写在问什么</h4>
          <p className="spi-terms-note">不同厂商的符号并不完全统一，最终要以该手册 Timing Requirements 表中的文字定义为准。</p>
          <dl>
            <div><dt>f<sub>SCLK</sub> / t<sub>SCLK</sub></dt><dd>允许的时钟频率 / 周期</dd></div>
            <div><dt>t<sub>HIGH</sub> / t<sub>LOW</sub></dt><dd>SCLK 高、低电平最短持续时间</dd></div>
            <div><dt>t<sub>SU</sub> / t<sub>H</sub></dt><dd>数据相对采样沿的建立 / 保持时间</dd></div>
            <div><dt>t<sub>DO</sub> / t<sub>V</sub></dt><dd>SCLK 到 MISO 输出有效的延迟</dd></div>
            <div><dt>t<sub>CSS</sub></dt><dd>CS 有效到第一个时钟边沿的建立时间</dd></div>
            <div><dt>t<sub>CSH</sub></dt><dd>最后时钟边沿到 CS 释放的保持时间</dd></div>
            <div><dt>t<sub>CSHI</sub></dt><dd>两次事务之间 CS 必须保持无效的时间</dd></div>
            <div><dt>t<sub>DIS</sub></dt><dd>CS 释放后 MISO 进入高阻需要的时间</dd></div>
          </dl>
        </div>
      </div>

      <div className="spi-debug-section">
        <div><span className="section-index">看症状找方向</span><h4>逻辑分析仪上出现这些现象，先检查什么</h4></div>
        <div className="spi-debug-grid">
          <article><span>数据整体错一位</span><strong>优先检查 CPHA</strong><p>主机可能在从机更新数据的同一边沿采样。</p></article>
          <article><span>第一条边沿方向不对</span><strong>优先检查 CPOL</strong><p>先看 CS 拉低前 SCLK 是否停在器件要求的电平。</p></article>
          <article><span>位值看似完全反序</span><strong>检查 MSB / LSB first</strong><p>时钟模式正确，也不代表发送位序正确。</p></article>
          <article><span>低速正常，高速出错</span><strong>检查频率与时序裕量</strong><p>核对 tDO、建立保持时间、走线负载、边沿质量和探头接法。</p></article>
          <article><span>首字节对，后续不对</span><strong>检查 CS 与 dummy 周期</strong><p>自动片选可能在字节间抬高，或器件需要额外等待 / 空时钟。</p></article>
          <article><span>MISO 电平互相打架</span><strong>检查多从机高阻</strong><p>可能同时选中了两个器件，或某个器件未及时释放 MISO。</p></article>
        </div>
      </div>

      <div className="spi-source-note">
        <strong>为什么必须看具体芯片手册？</strong>
        <p>SPI 是广泛采用的事实标准，但没有一份统一规范替所有器件规定帧格式和纳秒参数。四模式只解决边沿关系，命令、字长、速度和 CS 行为仍由器件定义。有些 MCU 还使用 CKE、NCPHA 等名称，位值含义可能与 CPHA 写法相反，应根据“在哪条边沿采样”核对，而不是只照抄寄存器值。</p>
        <div><a href="https://www.analog.com/en/resources/analog-dialogue/articles/2018/08/13/15/31/introduction-to-spi-interface.html" target="_blank" rel="noreferrer">Analog Devices：SPI 入门与四模式 ↗</a><a href="https://www.microchip.com/content/dam/mchp/documents/OTH/ApplicationNotes/ApplicationNotes/Atmel-2585-Setup-and-Use-of-the-SPI_ApplicationNote_AVR151.pdf" target="_blank" rel="noreferrer">Microchip AVR151：SPI 配置与时序 ↗</a></div>
      </div>
    </section>
  );
}

function CanDeepDive() {
  const [variantId, setVariantId] = useState<CanFrameVariantId>("classic-base");
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);
  const variant = canFrameVariants.find((item) => item.id === variantId) ?? canFrameVariants[0];
  const activeField = variant.fields[activeFieldIndex] ?? variant.fields[0];
  const fieldGroupLabels: Record<CanFieldGroup, string> = {
    start: "帧开始",
    arbitration: "仲裁字段",
    control: "控制字段",
    data: "数据字段",
    crc: "CRC 字段",
    ack: "ACK 字段",
    end: "帧结束",
  };

  function chooseVariant(next: CanFrameVariantId) {
    setVariantId(next);
    setActiveFieldIndex(0);
  }

  return (
    <section className="lesson-block can-deep-dive" aria-labelledby="can-deep-title">
      <div className="section-heading">
        <span className="section-index">03 · CAN 专题课</span>
        <h3 id="can-deep-title">从 CAN 2.0A / 2.0B，一直学到 CAN FD 与错误隔离</h3>
        <p>先逐位拆帧，再回答仲裁、位填充、CRC、ACK、错误状态、位时序和兼容性。下面的“位数”是规范含义；彩色块宽度为可读性做了压缩，不代表真实时间比例。</p>
      </div>

      <div className="can-precision-note">
        <div><span>先校正表述</span><strong>你给出的 2.0A 结构主线正确，但面试时要把这四处说完整</strong></div>
        <ol>
          <li><span>01</span><p><b>数据帧在 EOF 结束</b>；IFS 是帧后空间，不是数据帧字段。IFS 最先是 3 个隐性位的 Intermission。</p></li>
          <li><span>02</span><p><b>CRC 字段 = 15 位 CRC sequence + 1 位 CRC delimiter</b>，不能只说“CRC 校验”。</p></li>
          <li><span>03</span><p><b>ACK 字段 = ACK slot + ACK delimiter</b>。发送者在 slot 发隐性位，正确接收者用显性位覆盖。</p></li>
          <li><span>04</span><p><b>DLC 是长度代码</b>。经典 CAN 中 0～8 对应字节数；CAN FD 的 9～15 使用离散映射，不可直接当字节数。</p></li>
        </ol>
      </div>

      <div className="can-frame-picker" role="tablist" aria-label="选择 CAN 帧格式">
        {canFrameVariants.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={variantId === item.id}
            aria-controls="can-frame-panel"
            className={variantId === item.id ? "active" : ""}
            onClick={() => chooseVariant(item.id)}
          >
            <span>{item.id.startsWith("fd") ? "CAN FD" : "CLASSIC"}</span>
            <strong>{item.shortName}</strong>
            <small>{item.identifier} ID · {item.payload}</small>
          </button>
        ))}
      </div>

      <div id="can-frame-panel" className="can-frame-panel" role="tabpanel">
        <div className="can-frame-heading">
          <div><span className="section-index">当前帧格式</span><h4>{variant.title}</h4><p>{variant.subtitle}</p></div>
          <dl>
            <div><dt>标识符</dt><dd>{variant.identifier}</dd></div>
            <div><dt>最大载荷</dt><dd>{variant.payload}</dd></div>
            <div><dt>远程帧</dt><dd>{variant.remote}</dd></div>
          </dl>
        </div>

        <div className="can-frame-scroll" aria-label={`${variant.title}逐字段结构`}>
          <div className="can-frame-track">
            {variant.fields.map((field, index) => (
              <button
                key={`${field.label}-${index}`}
                type="button"
                className={`can-frame-field tone-${field.tone} ${index === activeFieldIndex ? "active" : ""}`}
                style={{ flexGrow: field.weight ?? 1 }}
                aria-pressed={index === activeFieldIndex}
                onClick={() => setActiveFieldIndex(index)}
              >
                <small>{fieldGroupLabels[field.group]}</small>
                <strong>{field.label}</strong>
                <span>{field.bits}</span>
              </button>
            ))}
            <span className="can-after-frame" aria-hidden="true">→</span>
            <div className="can-ifs-block" title="Intermission 是帧间空间的一部分，不属于数据帧本体">
              <small>帧后空间</small><strong>INTERMISSION</strong><span>3 recessive bits</span>
            </div>
          </div>
        </div>

        <div className="can-field-reading" aria-live="polite">
          <span>{fieldGroupLabels[activeField.group]}</span>
          <div><strong>{activeField.label} · {activeField.bits}</strong><p>{activeField.detail}</p></div>
          <small>点击上方任一字段查看说明</small>
        </div>
        <div className="can-field-legend" aria-label="字段颜色图例">
          <span><i className="tone-amber" />开始 / 应答</span><span><i className="tone-violet" />仲裁 / 结束</span><span><i className="tone-teal" />控制 / 校验</span><span><i className="tone-blue" />有效数据</span><em>EOF 后的虚线框不是帧字段</em>
        </div>
      </div>

      <div className="can-compare-section">
        <div><span className="section-index">2.0A VS 2.0B</span><h4>2.0B 不是“更快的 CAN”，核心变化是 11 位变 29 位标识符</h4><p>严格地说，CAN 2.0 规范的 Part B 同时描述基础格式和扩展格式；下表用“2.0B 扩展帧”指最常被问到的 29 位格式。</p></div>
        <div className="can-table-scroll">
          <table>
            <thead><tr><th>对比项</th><th>CAN 2.0A / 基础格式</th><th>CAN 2.0B / 扩展格式</th><th>面试要点</th></tr></thead>
            <tbody>
              <tr><th>标识符</th><td>11 bit，共 2,048 个理论取值</td><td>29 bit，共约 5.37 亿个理论取值</td><td>ID 是消息标签与优先级，不是设备地址</td></tr>
              <tr><th>仲裁字段</th><td>11-bit ID + RTR</td><td>11-bit Base ID + SRR + IDE + 18-bit Ext ID + RTR</td><td>扩展 ID 仍按从高到低逐位仲裁</td></tr>
              <tr><th>控制字段</th><td>IDE + r0 + DLC</td><td>r1 + r0 + DLC；IDE 已位于仲裁字段</td><td>两种帧的字段边界并不完全相同</td></tr>
              <tr><th>数据与 CRC</th><td>0～8 Byte，CRC-15</td><td>0～8 Byte，CRC-15</td><td>扩展 ID 不会把经典 CAN 载荷变大</td></tr>
              <tr><th>效率</th><td>帧较短、总线占用更少</td><td>至少多 20 个未填充位，延迟和带宽开销更高</td><td>能用 11 位规划清楚时，不必只为“更高级”选 29 位</td></tr>
              <tr><th>兼容历史</th><td>早期 Part A 控制器只理解基础格式</td><td>历史上有 2.0B-active 与 2.0B-passive 说法</td><td>passive 可容忍扩展帧但不处理；现代控制器通常支持两种格式</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="can-compare-section can-fd-compare">
        <div><span className="section-index">CLASSIC CAN VS CAN FD</span><h4>FD 的“Flexible”来自载荷扩大与帧内可选位率切换</h4><p>仲裁仍在所有节点都能可靠参与的标称位率下进行；只有 BRS=1 时，后续数据阶段才使用更快的位时序，ACK 与帧尾回到标称位率。</p></div>
        <div className="can-rate-track" aria-label="CAN FD 帧内位率切换示意">
          <div className="nominal"><small>标称位率</small><strong>SOF · 仲裁 · 控制前段</strong></div>
          <div className="data-rate"><small>BRS=1 后的数据位率</small><strong>ESI · DLC · DATA · CRC</strong></div>
          <div className="nominal end"><small>回到标称位率</small><strong>ACK · EOF · IFS</strong></div>
        </div>
        <div className="can-table-scroll">
          <table>
            <thead><tr><th>能力</th><th>经典 CAN</th><th>CAN FD</th></tr></thead>
            <tbody>
              <tr><th>标识符</th><td>11 bit 或 29 bit</td><td>仍是 11 bit 或 29 bit</td></tr>
              <tr><th>数据字段</th><td>0～8 Byte</td><td>0～64 Byte</td></tr>
              <tr><th>位率</th><td>整帧使用同一标称位率，经典高速 CAN 常见上限 1 Mbit/s</td><td>仲裁使用标称位率；BRS=1 时数据与 CRC 阶段可使用更高位率</td></tr>
              <tr><th>远程帧</th><td>支持，RTR=1</td><td>不支持，RTR 位置由固定显性的 RRS 取代</td></tr>
              <tr><th>DLC</th><td>0～8 直接表示字节数；9～15 仍不表示更长载荷</td><td>0～8 直接映射；9～15 映射到 12～64 Byte</td></tr>
              <tr><th>新增控制</th><td>无 FDF / BRS / ESI</td><td>FDF 区分格式，BRS 切位率，ESI 指示发送者错误状态</td></tr>
              <tr><th>CRC</th><td>CRC-15</td><td>≤16 Byte 用 CRC-17；20～64 Byte 用 CRC-21，并加强填充保护</td></tr>
              <tr><th>兼容性</th><td>普通经典控制器不能解析 FD 帧</td><td>FD 控制器可收发经典帧；发送 FD 帧时需确保经典节点容忍或静默</td></tr>
            </tbody>
          </table>
        </div>

        <div className="can-dlc-area">
          <div><span className="section-index">CAN FD DLC MAP</span><h4>四位 DLC 如何表示 64 Byte</h4><p>0～8 一一对应；从 9 开始使用离散档位。比如 10 Byte 业务数据需要装进 DLC=9 的 12 Byte 数据字段，剩余部分由上层约定填充。</p></div>
          <div className="can-dlc-grid">
            {canDlcMap.map((item) => <div key={item.dlc} className={item.dlc > 8 ? "extended" : ""}><span>DLC {item.dlc.toString(16).toUpperCase()}</span><strong>{item.bytes}</strong><small>Byte</small></div>)}
          </div>
        </div>
      </div>

      <div className="can-arbitration-section">
        <div><span className="section-index">仲裁不只看 ID 数字</span><h4>四种同发场景，把优先级一次说透</h4></div>
        <div className="can-arbitration-grid">
          <article><span>场景 01</span><strong>不同 ID：更早发出显性 0 的帧赢</strong><p>每个节点边发边读。发送隐性 1 却读回显性 0 的节点退出，获胜帧不被破坏，所以称“无损仲裁”。</p><div><b>0x123</b><i>胜</i><b className="lose">0x12B</b></div></article>
          <article><span>场景 02</span><strong>相同 ID：数据帧胜远程帧</strong><p>经典 CAN 的数据帧 RTR=0，远程帧 RTR=1。显性 0 覆盖隐性 1，数据无需等请求即可直接发送。</p><div><b>RTR 0</b><i>胜</i><b className="lose">RTR 1</b></div></article>
          <article><span>场景 03</span><strong>同一 11 位前缀：标准帧胜扩展帧</strong><p>标准数据帧在 RTR/SRR 位置获胜；标准远程帧则在 IDE 位置获胜。这是“ID 越小越高”没有说完的部分。</p><div><b>IDE 0</b><i>胜</i><b className="lose">IDE 1</b></div></article>
          <article><span>场景 04</span><strong>完全相同 ID：仲裁无法区分生产者</strong><p>若后续位不同会触发位错误；若完全相同，线路上看起来仍是一帧。协议设计应保证一个 ID 的生产责任清晰。</p><div><b>同 ID</b><i>继续比较</i><b className="lose">DATA</b></div></article>
        </div>
      </div>

      <div className="can-reliability-section">
        <div><span className="section-index">可靠性机制</span><h4>CAN 不是“有 CRC 就可靠”，而是多层检查 + 错误隔离</h4></div>
        <div className="can-reliability-grid">
          <article className="can-stuff-card">
            <span>BIT STUFFING</span><strong>连续 5 个相同位后，插入 1 个相反位</strong>
            <div className="can-bit-chips" aria-label="五个 0 后插入一个 1 的位填充示例"><b>0</b><b>0</b><b>0</b><b>0</b><b>0</b><b className="stuff">1<small>stuff</small></b><b>0</b><i>时间 →</i></div>
            <p>经典 CAN 的动态位填充覆盖 SOF 到 CRC sequence。插入位不属于原始数据，接收端会删除；若预期位置没有相反位，就产生 Stuff Error。CAN FD 的 CRC 区另有固定填充位和填充计数保护。</p>
          </article>
          <article className="can-error-types">
            <span>FIVE ERROR CHECKS</span><strong>五种高频错误类型</strong>
            <dl>
              <div><dt>BIT</dt><dd>发送值与总线回读不符；正常仲裁与 ACK 覆盖除外</dd></div>
              <div><dt>STUFF</dt><dd>该插入相反位的位置仍出现相同位</dd></div>
              <div><dt>CRC</dt><dd>接收端计算结果与帧内 CRC 不一致</dd></div>
              <div><dt>FORM</dt><dd>CRC delimiter、ACK delimiter、EOF 等固定格式位非法</dd></div>
              <div><dt>ACK</dt><dd>发送者在 ACK slot 没有读到任何显性应答</dd></div>
            </dl>
          </article>
        </div>

        <div className="can-error-state">
          <div><span className="section-index">FAULT CONFINEMENT</span><h4>错误多的节点会逐步失去“破坏总线”的能力</h4><p>TEC 是发送错误计数器，REC 是接收错误计数器。不同错误的加减幅度不同，发送侧严重错误通常受罚更重。</p></div>
          <div className="can-state-flow">
            <article className="active"><span>正常参与</span><strong>ERROR ACTIVE</strong><p>TEC &lt; 128 且 REC &lt; 128</p><small>可发 6 个显性位的主动错误标志</small></article>
            <i><b>任一计数 ≥ 128</b>→</i>
            <article className="passive"><span>限制影响</span><strong>ERROR PASSIVE</strong><p>TEC ≥ 128 或 REC ≥ 128</p><small>只能发 6 个隐性位的被动错误标志</small></article>
            <i><b>TEC ≥ 256</b>→</i>
            <article className="off"><span>隔离故障</span><strong>BUS OFF</strong><p>停止发送并不再影响总线</p><small>满足恢复观察条件后，通常还需软件策略允许重入</small></article>
          </div>
        </div>
      </div>

      <div className="can-bit-timing-section">
        <div><span className="section-index">BIT TIMING</span><h4>波特率相同还不够，采样点与重同步参数也要兼容</h4><p>一个 CAN 位被切成多个 Time Quantum（TQ）。下图是概念分段，不代表某个固定配置；具体数值要根据控制器时钟、总线长度、收发器延迟与振荡器误差计算。</p></div>
        <div className="can-bit-time-bar" aria-label="CAN 位时间的四个时间段">
          <div className="sync"><span>SYNC_SEG</span><strong>1 TQ</strong></div>
          <div className="prop"><span>PROP_SEG</span><strong>传播补偿</strong></div>
          <div className="phase-one"><span>PHASE_SEG1</span><strong>可重同步延长</strong></div>
          <div className="phase-two"><span>PHASE_SEG2</span><strong>可重同步缩短</strong></div>
          <i><b>采样点</b></i>
        </div>
        <div className="can-timing-grid">
          <article><strong>TQ / Time Quantum</strong><p>控制器时钟经预分频得到的最小时间单位；总 TQ 数与预分频共同决定位率。</p></article>
          <article><strong>Sample Point</strong><p>位值通常在 Phase_Seg1 结束处采样。位置太早或太晚都会吃掉传播与振铃裕量。</p></article>
          <article><strong>SJW</strong><p>同步跳转宽度，限定一次重同步最多调整多少 TQ，用于跟踪各节点时钟微小偏差。</p></article>
          <article><strong>Nominal / Data Timing</strong><p>CAN FD 分别配置仲裁阶段和数据阶段位时序；两套参数不能只按频率成比例照搬。</p></article>
          <article><strong>TDC</strong><p>高速数据阶段的发送延迟补偿，帮助发送节点把回读采样移到更合适的位置。</p></article>
          <article><strong>Topology</strong><p>主干、两端终端、短支线决定反射与传播延迟。更快的数据率通常要求更紧凑的物理网络。</p></article>
        </div>
      </div>

      <div className="can-interview-section">
        <div><span className="section-index">面试题库 · 22 题</span><h4>不要只背结论，展开每题检查自己能否讲清“为什么”</h4><p>建议先口述答案，再展开核对。真正高频的追问往往藏在 RTR、SRR、IDE、ACK、错误计数与 CAN FD 兼容性里。</p></div>
        <div className="can-interview-list">
          {canInterviewQuestions.map((item, index) => (
            <details key={item.q}>
              <summary><span>Q{String(index + 1).padStart(2, "0")}</span><strong>{item.q}</strong><i>＋</i></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="can-source-note">
        <strong>规范口径与继续阅读</strong>
        <p>本节采用当前常用术语 CBFF / CEFF / FBFF / FEFF，并把历史上常说的 CAN 2.0A / 2.0B 映射到基础与扩展格式。ISO 与非 ISO 的早期 CAN FD 在 CRC 保护上不兼容，现代新设计应使用 ISO CAN FD。</p>
        <div>
          <a href="https://www.can-cia.org/can-knowledge/can-cc" target="_blank" rel="noreferrer">CiA：经典 CAN 帧格式 ↗</a>
          <a href="https://www.can-cia.org/can-knowledge/can-fd-the-basic-idea" target="_blank" rel="noreferrer">CiA：CAN FD 原理与字段 ↗</a>
          <a href="https://can-cia.org/can-knowledge/cyclic-redundancy-check-crc-in-can-frames" target="_blank" rel="noreferrer">CiA：CAN CRC 机制 ↗</a>
          <a href="https://www.bosch-semiconductors.com/products/ip-modules/can-protocols/can-fd/" target="_blank" rel="noreferrer">Bosch：CAN FD 协议 ↗</a>
        </div>
      </div>
    </section>
  );
}

function ByteLab({ protocol }: { protocol: Protocol }) {
  const [value, setValue] = useState(0xA3);
  const bits = value.toString(2).padStart(8, "0").split("");
  const order = protocol.byteOrder === "lsb" ? [...bits].reverse() : bits;
  const orderLabel = protocol.byteOrder === "lsb" ? "LSB 先发" : protocol.byteOrder === "msb" ? "MSB 先发" : "常见 MSB 先发，但可配置";
  return (
    <section className="byte-lab">
      <div>
        <span className="section-index">动手推演</span>
        <h3>把一个字节拆成 8 个位</h3>
        <p>拖动数值，观察十六进制、二进制和线上发送顺序。CAN 的字段序列化更复杂；这里仅演示数据字节。</p>
      </div>
      <div className="lab-control">
        <label htmlFor="byte-value">数值 <strong>{value}</strong> = <strong>0x{value.toString(16).toUpperCase().padStart(2, "0")}</strong></label>
        <input id="byte-value" type="range" min="0" max="255" value={value} onChange={(event) => setValue(Number(event.target.value))} />
      </div>
      <div className="bit-readout" aria-label={`二进制 ${bits.join("")}`}>
        {bits.map((bit, index) => <span key={index}><small>bit {7 - index}</small><b>{bit}</b></span>)}
      </div>
      <div className="send-order"><strong>{protocol.name}：{orderLabel}</strong><div>{order.map((bit, index) => <span key={index}>{bit}</span>)}<i>时间 →</i></div></div>
    </section>
  );
}

function Quiz() {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const answered = Object.keys(answers).length;
  const score = quizQuestions.reduce((sum, question, index) => sum + (answers[index] === question.answer ? 1 : 0), 0);
  return (
    <section id="quiz" className="content-section quiz-section">
      <div className="section-title-row">
        <div><span className="eyebrow">SELF CHECK</span><h2>六道题，检查你是否真的分清了</h2><p>每题选完立即看到解释。错题不可怕，能说清“为什么”才算学会。</p></div>
        <div className="score-card"><span>当前得分</span><strong>{score} / {answered || 6}</strong><button type="button" onClick={() => setAnswers({})}>重新作答</button></div>
      </div>
      <div className="quiz-grid">
        {quizQuestions.map((question, index) => {
          const selected = answers[index];
          const done = selected !== undefined;
          return (
            <article className="quiz-card" key={question.q}>
              <span className="question-number">Q{index + 1}</span><h3>{question.q}</h3>
              <div className="quiz-options">
                {question.options.map((option, optionIndex) => {
                  const state = done ? optionIndex === question.answer ? "correct" : optionIndex === selected ? "wrong" : "" : "";
                  return <button key={option} type="button" className={state} disabled={done} onClick={() => setAnswers({ ...answers, [index]: optionIndex })}><span>{String.fromCharCode(65 + optionIndex)}</span>{option}</button>;
                })}
              </div>
              {done && <p className={`quiz-explain ${selected === question.answer ? "right" : "try-again"}`}>{selected === question.answer ? "答对了。" : "再记一下："}{question.explain}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function Home() {
  const [activeId, setActiveId] = useState("i2c");
  const [visited, setVisited] = useState<string[]>(["i2c"]);
  const [fontSize, setFontSize] = useState<FontSizeMode>("medium");
  const protocol = useMemo(() => protocols.find((item) => item.id === activeId) ?? protocols[1], [activeId]);

  useEffect(() => {
    let savedVisited: string[] | null = null;
    const saved = window.localStorage.getItem("signal-school-visited");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) savedVisited = parsed;
      } catch { /* ignore invalid local data */ }
    }

    const savedFontSize = window.localStorage.getItem("signal-school-font-size");
    const savedMode = fontSizeOptions.some((option) => option.id === savedFontSize) ? savedFontSize as FontSizeMode : null;
    const timer = window.setTimeout(() => {
      if (savedVisited) setVisited(savedVisited);
      if (savedMode) setFontSize(savedMode);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function chooseFontSize(next: FontSizeMode) {
    setFontSize(next);
    window.localStorage.setItem("signal-school-font-size", next);
  }

  function chooseProtocol(id: string) {
    setActiveId(id);
    setVisited((current) => {
      const next = current.includes(id) ? current : [...current, id];
      window.localStorage.setItem("signal-school-visited", JSON.stringify(next));
      return next;
    });
    window.requestAnimationFrame(() => document.getElementById("lesson")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const progress = Math.round((visited.length / protocols.length) * 100);

  return (
    <div className="site-shell" data-font-size={fontSize}>
      <aside className="sidebar">
        <a className="brand" href="#top" aria-label="信号小课堂首页"><span className="brand-mark">S</span><span>信号小课堂<small>通信协议入门</small></span></a>
        <div className="sidebar-progress"><div><span>学习进度</span><strong>{visited.length} / {protocols.length}</strong></div><div className="progress-track"><i style={{ width: `${progress}%` }} /></div><p>每打开一种协议，就点亮一节课程。</p></div>
        <nav aria-label="协议学习导航"><span className="nav-label">学习路径</span><div className="protocol-list">
          {protocols.map((item) => <button key={item.id} type="button" className={item.id === activeId ? "active" : ""} onClick={() => chooseProtocol(item.id)}><span>{item.order}</span><div><strong>{item.name}</strong><small>{item.fullName.split("（")[0]}</small></div>{visited.includes(item.id) && <i aria-label="已读">✓</i>}</button>)}
        </div></nav>
        <nav className="page-links" aria-label="页面章节"><a href="#basics">先学基础</a><a href="#compare">协议对比</a><a href="#quiz">自我测验</a><a href="#glossary">术语表</a></nav>
        <div className="sidebar-tip"><strong>学习建议</strong><p>先看波形，再读术语。每学完一种协议，用自己的话说出：谁发起、用几根线、怎样开始、怎样结束。</p></div>
      </aside>

      <main id="top" className="main-content">
        <header className="topbar">
          <a href="#top">通信基础</a>
          <span>零基础 · 可视化 · 可交互</span>
          <div className="topbar-actions">
            <div className="font-size-control" role="group" aria-label="调整页面字号">
              <span className="font-size-caption">字号</span>
              {fontSizeOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-label={option.label}
                  aria-pressed={fontSize === option.id}
                  title={option.label}
                  onClick={() => chooseFontSize(option.id)}
                >
                  {option.glyph}
                </button>
              ))}
            </div>
            <a className="outline-link" href="#quiz">去做测验 →</a>
          </div>
        </header>

        <section className="hero-section">
          <div className="hero-copy"><span className="eyebrow">COMMUNICATION PROTOCOLS · FROM ZERO</span><h1>从一根线开始，<br />看懂设备如何<span>对话</span></h1><p>不要求你懂电路，也不从缩写开始背。我们先把高低电平、时间和一帧数据看清楚，再依次学习 UART、I²C、SPI、CAN、RS-232 与 RS-485。</p><div className="hero-actions"><a className="primary-button" href="#basics">从基础开始</a><button type="button" className="secondary-button" onClick={() => chooseProtocol("i2c")}>直接看 I²C 时序</button></div></div>
          <div className="hero-visual" aria-label="数字信号从电平变成数据的示意图">
            <div className="visual-top"><span>先看电平变化</span><strong>再理解协议规则</strong></div>
            <div className="mini-wave"><span className="mini-label">SCL</span><div className="square-wave"><i/><i/><i/><i/><i/><i/><i/><i/></div></div>
            <div className="mini-wave"><span className="mini-label">SDA</span><div className="data-wave"><i/><i/><i/><i/><i/></div></div>
            <div className="decode-row"><span>START</span><span>ADDR 0x50</span><span>W</span><span>ACK</span></div>
            <div className="hero-note"><span>你不需要“猜”波形</span><p>每一个边沿、每一个字段都会逐步解释。</p></div>
          </div>
          <div className="hero-stats"><div><strong>6</strong><span>种常用接口</span></div><div><strong>0</strong><span>前置知识</span></div><div><strong>逐步</strong><span>交互时序</span></div></div>
        </section>

        <section id="basics" className="content-section basics-section">
          <div className="section-title-row"><div><span className="eyebrow">BEFORE PROTOCOLS</span><h2>先建立四个最重要的直觉</h2><p>下面四件事看懂后，所有串行协议都只是“线的数量、节奏和帧规则”不同。</p></div><span className="chapter-pill">第 0 课</span></div>
          <div className="basics-grid">
            <article><span className="basic-no">01</span><div className="level-demo"><i>高</i><b/><b className="low"/><i>低</i></div><h3>高低电平代表 0 和 1</h3><p>电压连续变化，但数字接收器会按阈值判断成 0 或 1。具体多少伏才算高，要看芯片电气规格。</p></article>
            <article><span className="basic-no">02</span><div className="edge-demo"><span/><i>上升沿</i><span className="down"/><i>下降沿</i></div><h3>边沿是“发生变化的时刻”</h3><p>从低到高叫上升沿，从高到低叫下降沿。很多协议用某个边沿采样数据。</p></article>
            <article><span className="basic-no">03</span><div className="clock-demo"><span>CLK</span><b/><b/><b/><b/></div><h3>同步协议共享节奏</h3><p>I²C、SPI 有时钟线；UART 没有时钟线，因此双方必须预先约好波特率。</p></article>
            <article><span className="basic-no">04</span><div className="diff-demo"><span>A</span><b/><span>B</span><b className="inverse"/></div><h3>单端看一根线，差分看两线之差</h3><p>RS-232 相对地判断单根线；RS-485 和 CAN 比较两根线，更能抵抗共同出现的噪声。</p></article>
          </div>
          <div className="concept-bridge"><div><strong>逻辑协议</strong><span>一帧里先发什么、后发什么</span><em>UART · I²C · SPI · CAN</em></div><b>＋</b><div><strong>电气层</strong><span>电压怎样在线缆上传输</span><em>TTL/CMOS · RS-232 · RS-485 · CAN PHY</em></div><p>最容易混淆的一点：<b>UART 不等于 RS-232，也不等于 RS-485。</b>UART 可以生成帧，再由不同收发器转换成不同电气信号。</p></div>
        </section>

        <section id="lesson" className="protocol-section" style={{ "--protocol-accent": protocol.accent, "--protocol-soft": protocol.soft } as CSSProperties}>
          <div className="protocol-switcher" aria-label="切换协议">{protocols.map((item) => <button key={item.id} type="button" className={item.id === activeId ? "active" : ""} onClick={() => chooseProtocol(item.id)}>{item.name}</button>)}</div>
          <div className="protocol-hero"><div><span className="lesson-number">第 {protocol.order} 课</span><h2>{protocol.name}<small>{protocol.fullName}</small></h2><p className="protocol-kicker">{protocol.kicker}</p><p className="protocol-summary">{protocol.summary}</p></div><aside><span>小白类比</span><strong>{protocol.tagline}</strong><p>{protocol.analogy}</p></aside></div>
          <div className="fact-grid">{protocol.facts.map((fact) => <div key={fact.label}><span>{fact.label}</span><strong>{fact.value}</strong><small>{fact.help}</small></div>)}</div>

          <section className="lesson-block">
            <div className="section-heading"><span className="section-index">01 · 先认线</span><h3>每根线分别在做什么</h3><p>“必须”表示最小通信连接通常需要；具体芯片可能有更多控制引脚。</p></div>
            <div className="pin-table" role="table" aria-label={`${protocol.name} 信号线`}>
              <div className="pin-row pin-head" role="row"><span>信号</span><span>作用</span><span>方向</span><span>是否必需</span></div>
              {protocol.pins.map((pin) => <div className="pin-row" role="row" key={pin.name}><strong>{pin.name}</strong><span>{pin.role}</span><span>{pin.direction}</span><em className={pin.must ? "must" : "optional"}>{pin.must ? "必须" : "可选"}</em></div>)}
            </div>
          </section>

          <TimingDiagram key={protocol.id} protocol={protocol} />
          {protocol.id === "spi" && <SpiModeLab />}

          {protocol.id === "can" ? <CanDeepDive /> : (
            <section className="lesson-block frame-section">
              <div className="section-heading"><span className="section-index">03 · 拆开一帧</span><h3>{protocol.frameTitle}</h3><p>把鼠标停在字段上可查看它的职责；字段宽度仅用于帮助理解，并非严格时间比例。</p></div>
              <div className="frame-strip">{protocol.frame.map((part) => <div key={part.label} className={`frame-part tone-${part.tone}`} style={{ flexGrow: part.weight ?? 1 }} title={part.detail}><strong>{part.label}</strong><span>{part.bits}</span><small>{part.detail}</small></div>)}</div>
            </section>
          )}

          <section className="lesson-block process-section">
            <div className="section-heading"><span className="section-index">04 · 完整过程</span><h3>一次通信到底怎么发生</h3></div>
            <div className="process-list">{protocol.steps.map((step, index) => <article key={step.title}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div></article>)}</div>
          </section>

          <div className="two-column-notes">
            <section className="rule-card"><span className="section-index">必须记住</span><h3>四条核心规则</h3><ul>{protocol.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul></section>
            <section className="pitfall-card"><span className="section-index">常见故障</span><h3>新手最容易踩的坑</h3><ul>{protocol.pitfalls.map((item) => <li key={item}>{item}</li>)}</ul></section>
          </div>

          <ByteLab protocol={protocol} />

          <section className="field-guide"><div><span className="section-index">实际调试</span><h3>拿到真实板子后，按这个顺序检查</h3><ol>{protocol.checklist.map((item, index) => <li key={item}><span>{index + 1}</span>{item}</li>)}</ol></div><aside><span>常见用途</span>{protocol.useCases.map((item) => <strong key={item}>{item}</strong>)}</aside></section>
        </section>

        <section id="compare" className="content-section compare-section">
          <div className="section-title-row"><div><span className="eyebrow">CHOOSE THE RIGHT ONE</span><h2>把六种接口放在一张表里</h2><p>不要只问“谁更快”。先问距离、节点数量、抗干扰、线数和是否需要统一仲裁。</p></div></div>
          <div className="compare-scroll"><table><thead><tr><th>接口</th><th>本质</th><th>线与拓扑</th><th>时钟 / 双工</th><th>地址与确认</th><th>最适合</th></tr></thead><tbody>
            <tr><th>UART</th><td>异步帧格式</td><td>TX/RX，点对点</td><td>无时钟，全双工</td><td>自身都没有</td><td>简单调试、模块通信</td></tr>
            <tr><th>I²C</th><td>板内同步总线</td><td>2 线，多从机</td><td>SCL，半双工</td><td>7/10 位地址，逐字节 ACK</td><td>低速配置与传感器</td></tr>
            <tr><th>SPI</th><td>同步移位接口</td><td>4+ 线，每从机常需 CS</td><td>SCLK，全双工</td><td>自身都没有</td><td>高速板内外设</td></tr>
            <tr><th>CAN</th><td>消息型多主总线</td><td>差分 2 线，多节点</td><td>位同步，广播</td><td>消息 ID，帧级 ACK</td><td>可靠实时控制网络</td></tr>
            <tr><th>RS-232</th><td>单端电气标准</td><td>TXD/RXD/GND，点对点</td><td>通常承载 UART，全双工</td><td>由上层定义</td><td>设备维护口、老式串口</td></tr>
            <tr><th>RS-485</th><td>差分电气标准</td><td>A/B，多点总线</td><td>常见半双工</td><td>由 Modbus 等上层定义</td><td>长线、工业现场</td></tr>
          </tbody></table></div>
          <div className="decision-grid"><article><span>线越少越好</span><strong>I²C</strong><p>同一块板上挂多个低速外设，两根信号线最省引脚。</p></article><article><span>板内速度优先</span><strong>SPI</strong><p>线数不是问题、希望实现简单并获得高吞吐时。</p></article><article><span>远距离多节点</span><strong>RS-485</strong><p>再搭配 Modbus RTU 或自定义上层协议。</p></article><article><span>可靠多主仲裁</span><strong>CAN</strong><p>多个控制器都可能主动发送，且需要硬件错误处理。</p></article></div>
        </section>

        <Quiz />

        <section id="glossary" className="content-section glossary-section">
          <div className="section-title-row"><div><span className="eyebrow">GLOSSARY</span><h2>遇到术语，回来查这张表</h2><p>第一次不用全部背住。能在波形和电路中指出它代表什么，就已经很好。</p></div></div>
          <div className="glossary-grid">{glossary.map(([term, detail]) => <article key={term}><strong>{term}</strong><p>{detail}</p></article>)}</div>
        </section>

        <footer><div className="brand"><span className="brand-mark">S</span><span>信号小课堂<small>把抽象协议画清楚</small></span></div><p>建议学习顺序：UART → I²C → SPI → RS-232 / RS-485 → CAN</p><a href="#top">回到顶部 ↑</a></footer>
      </main>
    </div>
  );
}
