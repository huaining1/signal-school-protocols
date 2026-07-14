"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";

type Point = { t: number; v: number };
type BusSlice = { start: number; end: number; label: string; tone?: "teal" | "blue" | "amber" | "violet" };
type Signal = {
  name: string;
  note: string;
  color?: string;
  points?: Point[];
  bus?: BusSlice[];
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

function bitPoints(start: number, end: number, bits: number[], idleBefore = 1, idleAfter = 1): Point[] {
  const width = (end - start) / bits.length;
  const points: Point[] = [{ t: 0, v: idleBefore }];
  bits.forEach((value, index) => points.push({ t: start + width * index, v: value }));
  points.push({ t: end, v: idleAfter }, { t: 100, v: idleAfter });
  return points;
}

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
      { name: "TX", note: "发送 0x55，8N1，低位先发", points: bitPoints(12, 92, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], 1, 1) },
      { name: "采样", note: "接收器通常在每个位的中部采样", bus: [
        { start: 12, end: 20, label: "START", tone: "amber" },
        { start: 20, end: 84, label: "0x55 · LSB first", tone: "blue" },
        { start: 84, end: 92, label: "STOP", tone: "teal" },
      ] },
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
      { name: "SCL", note: "每个字节后还有第 9 个 ACK 时钟", points: clockPoints(10, 92, 12, 1) },
      { name: "SDA", note: "SCL 高时保持稳定；START/STOP 除外", points: bitPoints(7, 94, [0,1,0,1,0,0,0,0,0,1,0,1,1,0,0,0], 1, 1), color: "#0e8c87" },
      { name: "解码", note: "示例：向 7 位地址 0x50 写入数据", bus: [
        { start: 0, end: 9, label: "START", tone: "amber" },
        { start: 9, end: 45, label: "ADDR 0x50", tone: "blue" },
        { start: 45, end: 52, label: "W", tone: "violet" },
        { start: 52, end: 59, label: "ACK", tone: "teal" },
        { start: 59, end: 87, label: "DATA 0xA3", tone: "blue" },
        { start: 87, end: 94, label: "ACK", tone: "teal" },
        { start: 94, end: 100, label: "STOP", tone: "amber" },
      ] },
    ],
    phases: [
      { label: "START", start: 0, end: 9, title: "SCL 为高时，SDA 从高变低", detail: "这是 I²C 唯一允许 SDA 在 SCL 高电平期间变化的特殊条件之一；所有从机都会开始监听。" },
      { label: "地址 + R/W", start: 9, end: 52, title: "先发 7 位地址，再发 1 位方向", detail: "R/W=0 表示主机写，R/W=1 表示主机读。地址和数据均从最高位开始。" },
      { label: "ACK", start: 52, end: 59, title: "第 9 个时钟由接收方回答", detail: "发送方释放 SDA，接收方拉低表示 ACK；保持高电平则是 NACK。" },
      { label: "数据", start: 59, end: 94, title: "每 8 位数据后都跟一个 ACK/NACK", detail: "写操作由从机 ACK；读操作通常由主机 ACK，最后一个字节后主机用 NACK 表示不再读取。" },
      { label: "STOP", start: 94, end: 100, title: "SCL 为高时，SDA 从低变高", detail: "总线被释放。若主机不想释放总线，可发 Repeated START 直接开始下一段操作。" },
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
    summary: "SPI 通常由主机控制 SCLK 和 CS。每个时钟边沿，MOSI 与 MISO 可以同时移动一位，因此天然适合高速、短距离的板内通信。",
    analogy: "主机先把某个从机的门牌 CS 拉低，再摇动时钟。每摇一下，主机和从机都可以把一位数据推到对方。",
    accent: "#3467c9",
    soft: "#edf2fd",
    facts: [
      { label: "同步方式", value: "同步", help: "SCLK 提供时钟" },
      { label: "基本连线", value: "4 根", help: "SCLK / MOSI / MISO / CS" },
      { label: "常见拓扑", value: "一主多从", help: "通常每个从机一根 CS" },
      { label: "双工", value: "全双工", help: "MOSI 与 MISO 同时传输" },
      { label: "协议开销", value: "很少", help: "没有统一地址、ACK 或 CRC" },
    ],
    pins: [
      { name: "SCLK / SCK", role: "主机输出串行时钟", direction: "主 → 从", must: true },
      { name: "MOSI", role: "Master Out, Slave In", direction: "主 → 从", must: true },
      { name: "MISO", role: "Master In, Slave Out", direction: "从 → 主", must: true },
      { name: "CS / SS", role: "选中目标从机，常见低有效", direction: "主 → 从", must: true },
    ],
    signals: [
      { name: "CS̅", note: "低电平期间从机被选中", points: [{t:0,v:1},{t:7,v:0},{t:93,v:1},{t:100,v:1}] },
      { name: "SCLK", note: "示例为 Mode 0：空闲低、上升沿采样", points: clockPoints(12, 88, 8, 0) },
      { name: "MOSI", note: "主机发送 0xA6", points: bitPoints(10, 90, [1,0,1,0,0,1,1,0], 0, 0), color: "#3467c9" },
      { name: "MISO", note: "从机同时返回 0x3C", points: bitPoints(10, 90, [0,0,1,1,1,1,0,0], 0, 0), color: "#7a5bd8" },
      { name: "解码", note: "同一组 8 个时钟同时完成收与发", bus: [
        { start: 7, end: 12, label: "选中", tone: "amber" },
        { start: 12, end: 88, label: "MOSI 0xA6 ⇄ MISO 0x3C", tone: "blue" },
        { start: 88, end: 95, label: "释放", tone: "teal" },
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
      { title: "主机选择从机", detail: "把目标器件的 CS 置为有效，其他从机的 MISO 应保持高阻。" },
      { title: "主机产生 SCLK", detail: "CPOL 决定空闲电平，CPHA 决定第几个边沿采样，组合成 Mode 0～3。" },
      { title: "双方同步移位", detail: "MOSI 与 MISO 可同时传输；位序通常可配置，很多芯片默认 MSB first。" },
      { title: "主机释放 CS", detail: "SPI 自身没有 ACK。是否成功，需要读状态寄存器或由上层机制确认。" },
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
    summary: "CAN 是面向消息的多主总线。节点广播带标识符的帧，标识符既表示内容也参与优先级仲裁。物理层使用 CAN_H/CAN_L 差分信号，抗干扰能力强。",
    analogy: "多个节点可以同时开口。发送隐性位的节点若听到总线上是显性位，就主动退出；获胜者继续发送，因此仲裁阶段不会破坏最终消息。",
    accent: "#147f76",
    soft: "#e8f6f3",
    facts: [
      { label: "同步方式", value: "位同步", help: "各节点从边沿重新同步" },
      { label: "基本连线", value: "CAN_H / CAN_L", help: "总线两端各 120 Ω" },
      { label: "常见拓扑", value: "多主总线", help: "短支线、主干结构" },
      { label: "通信方式", value: "广播", help: "接收者按标识符过滤" },
      { label: "优先级", value: "ID 越小越高", help: "显性 0 覆盖隐性 1" },
    ],
    pins: [
      { name: "CAN_TX / CAN_RX", role: "控制器与收发器之间的逻辑信号", direction: "芯片内部侧", must: true },
      { name: "CAN_H", role: "差分总线高线", direction: "双向", must: true },
      { name: "CAN_L", role: "差分总线低线", direction: "双向", must: true },
      { name: "120 Ω 终端", role: "主干两端吸收反射", direction: "电气条件", must: true },
    ],
    signals: [
      { name: "CAN_H", note: "高速 CAN 典型：显性时升高，隐性时约在中点", points: bitPoints(7, 93, [0.5,1,0.5,1,1,0.5,1,0.5,0.5,1,0.5], 0.5, 0.5), color: "#147f76" },
      { name: "CAN_L", note: "与 CAN_H 反向形成差分", points: bitPoints(7, 93, [0.5,0,0.5,0,0,0.5,0,0.5,0.5,0,0.5], 0.5, 0.5), color: "#2878d0" },
      { name: "总线位", note: "显性 0 会覆盖隐性 1", bus: [
        { start: 0, end: 8, label: "SOF", tone: "amber" },
        { start: 8, end: 42, label: "ID / 仲裁", tone: "violet" },
        { start: 42, end: 69, label: "DATA", tone: "blue" },
        { start: 69, end: 86, label: "CRC", tone: "teal" },
        { start: 86, end: 94, label: "ACK", tone: "amber" },
        { start: 94, end: 100, label: "EOF", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "SOF", start: 0, end: 8, title: "一个显性位宣告帧开始", detail: "总线空闲为隐性。SOF 让所有节点开始同步接收。" },
      { label: "仲裁", start: 8, end: 42, title: "标识符同时承担优先级", detail: "显性 0 覆盖隐性 1。发送 1 却读到 0 的节点停止发送，较小 ID 获胜。" },
      { label: "数据", start: 42, end: 69, title: "经典 CAN 每帧最多 8 字节", detail: "CAN FD 可携带最多 64 字节，并可在数据阶段使用更高比特率。" },
      { label: "校验", start: 69, end: 86, title: "CRC 与位填充帮助发现错误", detail: "连续出现 5 个相同位后会插入一个相反的填充位；接收端自动移除。" },
      { label: "ACK / EOF", start: 86, end: 100, title: "任何正确接收的节点都可写入 ACK", detail: "ACK 只说明至少一个节点正确接收，不代表具体应用已经处理。之后 7 个隐性位结束帧。" },
    ],
    frameTitle: "经典 CAN 数据帧的逻辑组成（简化）",
    frame: [
      { label: "SOF", bits: "1 bit", detail: "显性 0", tone: "amber", weight: 1 },
      { label: "ARBITRATION", bits: "ID + 控制", detail: "标准 ID 11 位，扩展 ID 29 位", tone: "violet", weight: 4 },
      { label: "CONTROL", bits: "含 DLC", detail: "指出数据长度等信息", tone: "teal", weight: 2 },
      { label: "DATA", bits: "0～8 bytes", detail: "经典 CAN；CAN FD 可到 64 字节", tone: "blue", weight: 5 },
      { label: "CRC", bits: "校验", detail: "检测传输错误", tone: "teal", weight: 2 },
      { label: "ACK + EOF", bits: "确认 / 结束", detail: "接收节点确认，7 个隐性位结束", tone: "amber", weight: 2 },
    ],
    steps: [
      { title: "所有节点监听总线", detail: "总线空闲时，任何节点都可以开始发送，CAN 没有固定主机。" },
      { title: "同时发送并逐位监听", detail: "节点一边发一边读回总线，以便完成仲裁和错误检测。" },
      { title: "优先级高的帧继续", detail: "较小标识符包含更早出现的显性 0，因此赢得仲裁。失败节点稍后自动重试。" },
      { title: "所有节点校验并过滤", detail: "硬件检查 CRC、格式和位填充；应用根据 ID 决定是否使用数据。" },
      { title: "错误节点受约束", detail: "错误计数器会让持续故障节点从 error active 逐步进入 error passive，严重时 bus off。" },
    ],
    rules: ["总线主干两端各放一个 120 Ω 终端，不能每个节点都放", "支线应尽量短", "所有节点必须使用兼容的波特率与采样点", "标识符表示消息内容，不是简单的设备地址"],
    pitfalls: ["把 ID 当成节点地址", "终端电阻数量或位置错误", "A/B 类似概念套到 CAN_H/CAN_L", "只看 ACK 就认为应用层已经处理"],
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
      { name: "UART", note: "MCU 侧逻辑：高=1，低=0", points: bitPoints(10, 92, [0,1,0,1,1,0,0,1,0,1], 1, 1), color: "#2878d0" },
      { name: "RS-232", note: "线缆侧极性反相：负电压=1，正电压=0", points: bitPoints(10, 92, [1,0,1,0,0,1,1,0,1,0], 0, 0), color: "#5269b2" },
      { name: "含义", note: "收发器只改变电气表示，不改变位顺序", bus: [
        { start: 0, end: 10, label: "MARK / 空闲", tone: "teal" },
        { start: 10, end: 20, label: "START", tone: "amber" },
        { start: 20, end: 84, label: "UART DATA", tone: "blue" },
        { start: 84, end: 100, label: "STOP", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "转换前", start: 0, end: 10, title: "MCU 引脚不能直接连接真正的 RS-232", detail: "MCU UART 通常是 0～3.3 V 或 0～5 V；RS-232 使用正负电压，直接连接可能无法识别甚至损坏引脚。" },
      { label: "起始位", start: 10, end: 20, title: "逻辑 0 在线缆上表现为正电压", detail: "这与 MCU 逻辑侧的“低电平=0”相反，因此波形看上去被上下翻转。" },
      { label: "数据", start: 20, end: 84, title: "帧格式仍通常来自 UART", detail: "波特率、8N1、位序等仍由 UART 或上层协议决定，RS-232 本身不规定消息字段。" },
      { label: "停止位", start: 84, end: 100, title: "逻辑 1 对应负电压，也叫 MARK", detail: "常见 DB9 接口还可能带 RTS、CTS、DTR、DSR 等流控或状态线。" },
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
      { name: "DE", note: "发送前使能，最后一位真正发完后再关闭", points: [{t:0,v:0},{t:8,v:1},{t:91,v:0},{t:100,v:0}], color: "#d48724" },
      { name: "A", note: "示意差分线之一；A/B 极性命名存在厂商差异", points: bitPoints(13, 88, [1,0,1,1,0,0,1,0,1], 0.5, 0.5), color: "#148b74" },
      { name: "B", note: "与 A 反向变化", points: bitPoints(13, 88, [0,1,0,0,1,1,0,1,0], 0.5, 0.5), color: "#2878d0" },
      { name: "总线状态", note: "帧内容可能来自 UART + Modbus RTU 等上层", bus: [
        { start: 0, end: 8, label: "空闲", tone: "teal" },
        { start: 8, end: 14, label: "DE 建立", tone: "amber" },
        { start: 14, end: 87, label: "UART / 上层帧", tone: "blue" },
        { start: 87, end: 93, label: "释放", tone: "amber" },
        { start: 93, end: 100, label: "静默", tone: "teal" },
      ] },
    ],
    phases: [
      { label: "空闲偏置", start: 0, end: 8, title: "没人发送时，总线也需要稳定状态", detail: "偏置电阻或带 fail-safe 的接收器避免空闲总线漂浮。偏置只应由合适的位置提供。" },
      { label: "使能驱动", start: 8, end: 14, title: "半双工发送前先打开 DE", detail: "要给收发器留出使能建立时间。多节点系统必须保证同一时刻只有允许的节点驱动总线。" },
      { label: "差分传输", start: 14, end: 87, title: "接收器判断 A 与 B 的电压差", detail: "RS-485 只定义电气层；线上可以跑 Modbus RTU、DMX512 或自定义 UART 帧。" },
      { label: "释放总线", start: 87, end: 93, title: "最后一个停止位发完后再关闭 DE", detail: "太早会截断最后一位，太晚会占住总线，挡住从机应答。需要等待发送移位寄存器真正为空。" },
      { label: "静默间隔", start: 93, end: 100, title: "上层协议可能要求帧间空闲", detail: "例如 Modbus RTU 用字符时间间隔划分帧，但这是 Modbus 的规则，不是 RS-485 自身的规则。" },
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
];

function levelTop(value: number) {
  if (value >= 0.75) return 17;
  if (value <= 0.25) return 72;
  return 45;
}

function WaveSignal({ signal }: { signal: Signal }) {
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
        {signal.bus?.map((slice, index) => (
          <span key={`${slice.label}-${index}`} className={`bus-slice tone-${slice.tone ?? "blue"}`} style={{ left: `${slice.start}%`, width: `${slice.end - slice.start}%` }}>
            {slice.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function TimingDiagram({ protocol }: { protocol: Protocol }) {
  const [activeStep, setActiveStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const phase = protocol.phases[activeStep];

  useEffect(() => {
    setActiveStep(0);
    setPlaying(false);
  }, [protocol.id]);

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
          <p>点击阶段名称，图中会高亮对应区间。波形从左向右表示时间推进。</p>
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
          <div className="time-ruler"><span>时间 →</span><i>0</i><i>25%</i><i>50%</i><i>75%</i><i>100%</i></div>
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
    const saved = window.localStorage.getItem("signal-school-visited");
    if (saved) {
      try { setVisited(JSON.parse(saved)); } catch { /* ignore invalid local data */ }
    }

    const savedFontSize = window.localStorage.getItem("signal-school-font-size");
    if (fontSizeOptions.some((option) => option.id === savedFontSize)) {
      setFontSize(savedFontSize as FontSizeMode);
    }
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

          <TimingDiagram protocol={protocol} />

          <section className="lesson-block frame-section">
            <div className="section-heading"><span className="section-index">03 · 拆开一帧</span><h3>{protocol.frameTitle}</h3><p>把鼠标停在字段上可查看它的职责；字段宽度仅用于帮助理解，并非严格时间比例。</p></div>
            <div className="frame-strip">{protocol.frame.map((part) => <div key={part.label} className={`frame-part tone-${part.tone}`} style={{ flexGrow: part.weight ?? 1 }} title={part.detail}><strong>{part.label}</strong><span>{part.bits}</span><small>{part.detail}</small></div>)}</div>
          </section>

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
