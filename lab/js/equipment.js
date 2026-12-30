/**
 * ChemBench · 完整实验仪器与器材规格库 (36 种常见无机/分析/有机/物理化学实验仪器)
 * 全部配备手工技术线框 SVG 图标、真实容量、空重与 3D 渲染形态定义
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  const EQUIPMENT = [
    // ==================== 一、玻璃与陶瓷容器 (16种) ====================
    {
      id: 'beaker_100', name: '100 mL 小烧杯', category: 'vessel', kind: 'vessel',
      shape: 'beaker', capacity: 100, tareMass: 56.2, w: 78, h: 92,
      desc: '精致小容量实验烧杯',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 10h16l-.8 18a2.5 2.5 0 0 1-2.5 2.5h-9.4a2.5 2.5 0 0 1-2.5-2.5L10 10z"/><path d="M8 10h3M14 16h4M14 21h6"/></svg>'
    },
    {
      id: 'beaker_250', name: '250 mL 烧杯', category: 'vessel', kind: 'vessel',
      shape: 'beaker', capacity: 250, tareMass: 108.4, w: 92, h: 108,
      desc: '标准通用硼硅烧杯，可加热与搅拌',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 7h20l-1 22a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3L8 7z"/><path d="M6 7h4"/><path d="M13 14h5M13 19h7M13 24h5"/></svg>'
    },
    {
      id: 'beaker_500', name: '500 mL 大烧杯', category: 'vessel', kind: 'vessel',
      shape: 'beaker', capacity: 500, tareMass: 162.8, w: 112, h: 128,
      desc: '大容量反应与配液烧杯',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 6h24l-1.2 23a3 3 0 0 1-3 3H10.2a3 3 0 0 1-3-3L6 6z"/><path d="M4 6h4"/><path d="M11 13h6M11 18h8M11 23h6"/></svg>'
    },
    {
      id: 'beaker_1000', name: '1000 mL 巨型烧杯', category: 'vessel', kind: 'vessel',
      shape: 'beaker', capacity: 1000, tareMass: 245.0, w: 124, h: 142,
      desc: '大型演示实验专用 1L 烧杯',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 5h26l-1.2 25a3 3 0 0 1-3 3H9.2a3 3 0 0 1-3-3L5 5z"/><path d="M3 5h4M10 12h7M10 18h9M10 24h7"/></svg>'
    },
    {
      id: 'erlenmeyer_250', name: '250 mL 锥形瓶', category: 'vessel', kind: 'vessel',
      shape: 'erlenmeyer', capacity: 250, tareMass: 114.2, w: 96, h: 118,
      desc: '酸碱滴定与手摇振荡专用容器',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 5h8M15 5v8L7 28a3 3 0 0 0 2.6 4.5h16.8A3 3 0 0 0 29 28L21 13V5"/><path d="M11 23h14"/></svg>'
    },
    {
      id: 'test_tube', name: '50 mL 试管', category: 'vessel', kind: 'vessel',
      shape: 'testtube', capacity: 50, tareMass: 24.5, w: 36, h: 118,
      desc: '定性检验与微量加热试管（配木座）',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 5h10M14 5v20a4 4 0 0 0 8 0V5"/><path d="M14 19h8"/></svg>'
    },
    {
      id: 'round_flask', name: '250 mL 圆底烧瓶', category: 'vessel', kind: 'vessel',
      shape: 'roundflask', capacity: 250, tareMass: 121.0, w: 96, h: 120,
      desc: '24/40 磨口受热均匀，适合高温反应',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 4h8M15 4v9.2A9.5 9.5 0 1 0 21 13.2V4"/></svg>'
    },
    {
      id: 'three_neck_flask', name: '250 mL 三颈烧瓶', category: 'vessel', kind: 'vessel',
      shape: 'threeneck', capacity: 250, tareMass: 148.0, w: 102, h: 122,
      desc: '有机合成标准三口圆底反应瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="18" cy="23" r="9"/><path d="M15 5h6v9h-6zM8 10l4 6M28 10l-4 6"/></svg>'
    },
    {
      id: 'volumetric_flask', name: '250 mL 容量瓶', category: 'vessel', kind: 'vessel',
      shape: 'volumetric', capacity: 250, tareMass: 126.5, w: 90, h: 140,
      desc: '精确定容与标准溶液配制（带刻度环）',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 4h6M16 4v12.5L9 27a4 4 0 0 0 3.5 5.5h11A4 4 0 0 0 27 27l-7-10.5V4"/><path d="M14 12h8"/></svg>'
    },
    {
      id: 'cylinder_100', name: '100 mL 量筒', category: 'vessel', kind: 'vessel',
      shape: 'cylinder', capacity: 100, tareMass: 68.0, w: 46, h: 132,
      desc: '六角厚底座与蓝色防摔环精确量筒',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 5h10v25H13z"/><path d="M9 30h18M15 10h4M15 15h5M15 20h4M15 25h5"/></svg>'
    },
    {
      id: 'gas_jar', name: '250 mL 集气瓶', category: 'vessel', kind: 'vessel',
      shape: 'gasjar', capacity: 250, tareMass: 175.0, w: 86, h: 118,
      desc: '厚壁磨砂口广口集气与燃烧演示瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 7h18M11 7v24h14V7"/><path d="M11 11h14"/></svg>'
    },
    {
      id: 'reagent_bottle', name: '250 mL 棕色试剂瓶', category: 'vessel', kind: 'vessel',
      shape: 'reagentbottle', capacity: 250, tareMass: 168.0, w: 84, h: 122,
      desc: '避光磨砂琥珀玻璃储液瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 5h8v5l4 4v17H10V14l4-4V5z"/><rect x="13" y="18" width="10" height="8"/></svg>'
    },
    {
      id: 'crystallizing_dish', name: '玻璃结晶皿', category: 'vessel', kind: 'vessel',
      shape: 'crystaldish', capacity: 200, tareMass: 96.0, w: 116, h: 52,
      desc: '敞口广底硼硅皿，适合观察晶体与钠反应',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 14h26v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V14z"/><path d="M5 20h26"/></svg>'
    },
    {
      id: 'evap_dish', name: '陶瓷蒸发皿', category: 'vessel', kind: 'vessel',
      shape: 'dish', capacity: 120, tareMass: 85.0, w: 108, h: 48,
      desc: '耐高温白瓷敞口浓缩与结晶皿',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 15h26c-1 9-6 13-13 13S6 24 5 15z"/><path d="M12 28h12"/></svg>'
    },
    {
      id: 'crucible', name: '耐高温陶瓷坩埚', category: 'vessel', kind: 'vessel',
      shape: 'crucible', capacity: 60, tareMass: 52.0, w: 72, h: 66,
      desc: '耐 1200°C 灼烧，专用于化学火山与高温分解',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 11h18l-3 18H12L9 11z"/><path d="M7 11h22M14 7h8"/></svg>'
    },
    {
      id: 'mortar_pestle', name: '研钵与研杵', category: 'vessel', kind: 'vessel',
      shape: 'mortar', capacity: 100, tareMass: 280.0, w: 104, h: 64,
      desc: '厚壁釉面瓷研钵，搅拌可研磨固体反应物',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 16h24c-1 9-5 13-12 13S7 25 6 16z"/><path d="M21 16l6-9"/></svg>'
    },

    // ==================== 二、滴定、分液与移液 (5种) ====================
    {
      id: 'burette_50', name: '50 mL 滴定管', category: 'transfer', kind: 'burette',
      shape: 'burette', capacity: 50, tareMass: 52.0, w: 44, h: 196,
      desc: '铁架台蝴蝶夹+四氟旋塞逐滴滴加',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 4h6v21l-3 7-3-7V4z"/><path d="M12 24h12M16 9h3M16 14h3M16 19h3"/></svg>'
    },
    {
      id: 'sep_funnel', name: '250 mL 分液漏斗', category: 'transfer', kind: 'burette',
      shape: 'sepfunnel', capacity: 250, tareMass: 98.0, w: 68, h: 186,
      desc: '梨形萃取分液漏斗，铁架台铁圈支撑控速放液',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 4h6v4c5 3 5 10 0 15l-3 9-3-9c-5-5-5-12 0-15V4z"/><path d="M13 24h10"/></svg>'
    },
    {
      id: 'dropper', name: '胶头滴管', category: 'transfer', kind: 'dropper',
      shape: 'dropper', capacity: 10, tareMass: 8.5, w: 30, h: 112,
      desc: '拖入容器吸液，移至目标容器逐滴滴加',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 11a3 3 0 1 1 6 0v3h-6v-3z"/><path d="M16 14h4v12l-2 6-2-6V14z"/></svg>'
    },
    {
      id: 'micropipette', name: '精密移液枪 (1 mL)', category: 'transfer', kind: 'dropper',
      shape: 'micropipette', capacity: 2, tareMass: 46.0, w: 34, h: 124,
      desc: '人体工学可调微量移液器，精准移取 1 mL',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 4h6v4h-6zM14 8h8v12l-3 4v7l-1 2-1-2v-7l-3-4V8z"/><path d="M22 10h3v4h-3"/></svg>'
    },
    {
      id: 'wash_bottle', name: '蒸馏水洗瓶', category: 'transfer', kind: 'washbottle',
      shape: 'washbottle', capacity: 250, tareMass: 42.0, w: 62, h: 118,
      desc: '拖至任意容器上方松开，立即喷淋加入 20 mL 蒸馏水',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="11" y="13" width="14" height="18" rx="2"/><path d="M15 13V9h6v4M18 9V5l7 3"/></svg>'
    },

    // ==================== 三、加热、制冷与物理分离/电解设备 (7种) ====================
    {
      id: 'bunsen_burner', name: '本生灯', category: 'thermal', kind: 'heater',
      shape: 'burner', capacity: 0, tareMass: 310.0, w: 86, h: 98,
      desc: '燃气明火加热 (最高 660°C)，配三脚架石棉网',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M18 5c3 4 3 8 0 10-3-2-3-6 0-10z"/><path d="M16 16h4v11h-4z"/><path d="M9 31h18l-2-4H11l-2 4z"/></svg>'
    },
    {
      id: 'alcohol_lamp', name: '酒精灯', category: 'thermal', kind: 'heater',
      shape: 'alcohollamp', capacity: 0, tareMass: 185.0, w: 80, h: 88,
      desc: '经典玻璃酒精灯 (最高 450°C)，柔和金焰',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M18 6c2.5 3.5 2.5 7 0 9-2.5-2-2.5-5.5 0-9z"/><path d="M14 17h8M10 31h16c2-5 1-11-4-14h-8c-5 3-6 9-4 14z"/></svg>'
    },
    {
      id: 'hotplate', name: '磁力搅拌加热台', category: 'thermal', kind: 'hotplate',
      shape: 'hotplate', capacity: 0, tareMass: 1200.0, w: 128, h: 52,
      desc: '微晶陶瓷恒温加热 (350°C) + 磁力搅拌',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="14" width="28" height="15" rx="2"/><path d="M8 14v-2h20v2"/><circle cx="11" cy="22" r="2.2"/><circle cx="25" cy="22" r="2.2"/></svg>'
    },
    {
      id: 'heating_mantle', name: '烧瓶电热套', category: 'thermal', kind: 'hotplate',
      shape: 'mantle', capacity: 0, tareMass: 960.0, w: 116, h: 66,
      desc: '圆底烧瓶专用半球形无明火电热套 (450°C)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 15h24v12a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V15z"/><path d="M10 15c2 6 14 6 16 0"/><circle cx="24" cy="24" r="2"/></svg>'
    },
    {
      id: 'ice_bath', name: '冰水浴槽', category: 'thermal', kind: 'cooler',
      shape: 'icebath', capacity: 0, tareMass: 420.0, w: 132, h: 58,
      desc: '不锈钢双壁冰水浴，将容器快速制冷至 0°C',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 13h26v14a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V13z"/><path d="M10 18l3-2 3 2M20 19l3-2 3 2M13 24h10"/></svg>'
    },
    {
      id: 'centrifuge', name: '台式高速离心机', category: 'thermal', kind: 'centrifuge',
      shape: 'centrifuge', capacity: 0, tareMass: 2100.0, w: 126, h: 72,
      desc: '放上含沉淀容器并开启，瞬间高速沉降分离固液',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="13" width="26" height="16" rx="3"/><path d="M9 13c2-5 16-5 18 0"/><circle cx="18" cy="21" r="4"/></svg>'
    },
    {
      id: 'dc_power', name: '直流电解电源 (0-24V)', category: 'thermal', kind: 'electrolysis',
      shape: 'dcpower', capacity: 0, tareMass: 1650.0, w: 124, h: 76,
      desc: '通电后对旁边容器内溶液进行真实电解 (水/食盐水/CuSO₄)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="9" width="28" height="19" rx="2"/><rect x="8" y="13" width="12" height="6"/><circle cx="26" cy="16" r="2"/><path d="M9 24h4M23 24h4"/></svg>'
    },

    // ==================== 四、精密测量与分析仪器 (4种) ====================
    {
      id: 'balance', name: '电子分析天平', category: 'measure', kind: 'balance',
      shape: 'balance', capacity: 0, tareMass: 980.0, w: 136, h: 56,
      desc: '0.01 g 精度动态称量与去皮 (带防风环)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 13h22"/><path d="M14 13v3h8v-3"/><rect x="5" y="16" width="26" height="13" rx="2"/><rect x="10" y="20" width="16" height="5"/></svg>'
    },
    {
      id: 'thermometer', name: '数字温度计探头', category: 'measure', kind: 'probe_temp',
      shape: 'thermometer', capacity: 0, tareMass: 32.0, w: 32, h: 122,
      desc: '插入任意容器在 3D 表头实时读温',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M16 6a2 2 0 1 1 4 0v16.5a4.5 4.5 0 1 1-4 0V6z"/><circle cx="18" cy="26" r="1.5" fill="currentColor"/></svg>'
    },
    {
      id: 'ph_meter', name: 'pH 计电极探头', category: 'measure', kind: 'probe_ph',
      shape: 'phmeter', capacity: 0, tareMass: 45.0, w: 36, h: 122,
      desc: '插入容器实时读取精确 pH 值',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="11" y="4" width="14" height="10" rx="1.5"/><path d="M18 14v15"/><circle cx="18" cy="30" r="2"/></svg>'
    },
    {
      id: 'cond_meter', name: '数字电导率仪', category: 'measure', kind: 'probe_cond',
      shape: 'condmeter', capacity: 0, tareMass: 48.0, w: 36, h: 122,
      desc: '铂黑电极检测强弱电解质实时电导率 (mS/cm)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="10" y="4" width="16" height="10" rx="1.5"/><path d="M16 14v16M20 14v16"/></svg>'
    },

    // ==================== 五、辅助检验与操作工具 (4种) ====================
    {
      id: 'glass_rod', name: '玻璃搅拌棒', category: 'tool', kind: 'rod',
      shape: 'rod', capacity: 0, tareMass: 18.0, w: 22, h: 126,
      desc: '拖入容器搅拌，加快溶解、研磨与反应速率',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="25" y1="6" x2="11" y2="30"/></svg>'
    },
    {
      id: 'splint', name: '带火星 / 燃着木条', category: 'tool', kind: 'splint',
      shape: 'splint', capacity: 0, tareMass: 4.0, w: 32, h: 118,
      desc: '移至产气容器口检验 O₂(复燃)、H₂(爆鸣)、CO₂(熄灭)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="25" y1="7" x2="12" y2="29"/><path d="M11 25c-2 2-2 5 0 6 2-1 2-4 0-6z"/></svg>'
    },
    {
      id: 'flame_wire', name: '焰色反应铂丝棒', category: 'tool', kind: 'flamewire',
      shape: 'flamewire', capacity: 0, tareMass: 12.0, w: 28, h: 124,
      desc: '蘸取金属盐后移至本生灯火焰观察特征焰色',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="18" y1="6" x2="18" y2="25"/><circle cx="18" cy="28" r="3"/></svg>'
    },
    {
      id: 'ph_paper', name: '广泛 pH 试纸盒', category: 'tool', kind: 'phpaper',
      shape: 'phpaper', capacity: 0, tareMass: 25.0, w: 58, h: 58,
      desc: '拖至容器上方测液，试纸瞬间显色并报告比色 pH',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="16" cy="18" r="9"/><path d="M23 22l7 4v4l-9-4"/></svg>'
    },

    // ==================== 六、扩充特种玻璃容器 (+10种，共26种容器) ====================
    {
      id: 'erlenmeyer_50', name: '50 mL 小锥形瓶', category: 'vessel', kind: 'vessel',
      shape: 'erlenmeyer', capacity: 50, tareMass: 48.0, w: 74, h: 92,
      desc: '微量滴定与半微量有机实验专用',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 9h6M16 9v6l-6 12a2.5 2.5 0 0 0 2.2 3.5h11.6A2.5 2.5 0 0 0 26 27l-6-12V9"/></svg>'
    },
    {
      id: 'erlenmeyer_500', name: '500 mL 大锥形瓶', category: 'vessel', kind: 'vessel',
      shape: 'erlenmeyer', capacity: 500, tareMass: 176.0, w: 112, h: 132,
      desc: '大容量溶液配制与振荡混合锥形瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 4h10M14 4v8L5 28a3 3 0 0 0 2.6 4.5h20.8A3 3 0 0 0 31 28L22 12V4"/></svg>'
    },
    {
      id: 'flat_flask', name: '250 mL 平底烧瓶', category: 'vessel', kind: 'vessel',
      shape: 'flatflask', capacity: 250, tareMass: 118.0, w: 94, h: 118,
      desc: '无需软木圈可直接平稳放置台面的圆烧瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 4h8M15 4v9a9.5 9.5 0 0 0-5.5 16h17A9.5 9.5 0 0 0 21 13V4"/></svg>'
    },
    {
      id: 'distill_flask', name: '250 mL 蒸馏烧瓶', category: 'vessel', kind: 'vessel',
      shape: 'distillflask', capacity: 250, tareMass: 132.0, w: 102, h: 124,
      desc: '带斜向下蒸馏支管的经典分馏烧瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 4h8M15 4v9a9 9 0 1 0 6 0V4"/><path d="M21 9l9 5"/></svg>'
    },
    {
      id: 'iodine_flask', name: '100 mL 碘量瓶', category: 'vessel', kind: 'vessel',
      shape: 'iodineflask', capacity: 100, tareMass: 94.0, w: 86, h: 116,
      desc: '喇叭口水封磨砂塞，专防碘挥发的氧化还原滴定瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 5h12l-2 5v4l7 15a2.5 2.5 0 0 1-2.3 3.5H9.3A2.5 2.5 0 0 1 7 29l7-15v-4l-2-5z"/><path d="M15 3h6v4h-6z"/></svg>'
    },
    {
      id: 'weighing_bottle', name: '称量瓶 (磨砂盖)', category: 'vessel', kind: 'vessel',
      shape: 'weighingbottle', capacity: 40, tareMass: 34.5, w: 62, h: 72,
      desc: '基准物质精密减量法称量专用玻璃瓶',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="11" y="13" width="14" height="17" rx="2"/><path d="M10 13h16v-3H10zM15 7h6v3h-6z"/></svg>'
    },
    {
      id: 'buchner_flask', name: '抽滤瓶 + 布氏漏斗', category: 'vessel', kind: 'vessel',
      shape: 'buchner', capacity: 250, tareMass: 215.0, w: 104, h: 146,
      desc: '带抽气支管厚壁吸滤瓶与白瓷布氏漏斗，高效过滤',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M11 4h14v6l-4 4v3l7 13H8l7-13v-3l-4-4V4z"/><path d="M22 18h8"/></svg>'
    },
    {
      id: 'u_tube', name: 'U 形电解管', category: 'vessel', kind: 'vessel',
      shape: 'utube', capacity: 100, tareMass: 88.0, w: 92, h: 118,
      desc: '经典双臂 U 形玻璃管，配合直流电源两极分离演示',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 6h6v17a3 3 0 0 0 6 0V6h6v17a9 9 0 0 1-18 0V6z"/></svg>'
    },
    {
      id: 'watch_glass', name: '硼硅表面皿', category: 'vessel', kind: 'vessel',
      shape: 'watchglass', capacity: 35, tareMass: 28.0, w: 96, h: 32,
      desc: '透明凹面圆玻璃皿，用于少量固体观察与蒸发',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 18c4 7 22 7 26 0"/><ellipse cx="18" cy="18" rx="13" ry="3.5"/></svg>'
    },
    {
      id: 'petri_dish', name: '玻璃培养皿', category: 'vessel', kind: 'vessel',
      shape: 'petridish', capacity: 80, tareMass: 54.0, w: 102, h: 36,
      desc: '平底透明培养皿，适合指示剂扩散与金属晶体生长',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="18" cy="17" rx="12" ry="4"/><path d="M6 17v6c0 2.2 5.4 4 12 4s12-1.8 12-4v-6"/></svg>'
    },

    // ==================== 七、有机合成、冷凝、萃取与制气装置 (+9种) ====================
    {
      id: 'liebig_condenser', name: '直形冷凝管', category: 'apparatus', kind: 'condenser',
      shape: 'liebig', capacity: 0, tareMass: 195.0, w: 110, h: 138,
      desc: '双层玻璃水冷冷凝管（带上下水嘴），降低旁侧沸腾烧瓶蒸汽温度',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="6" y1="28" x2="30" y2="8"/><rect x="11" y="13" width="14" height="10" transform="rotate(-40 18 18)"/><path d="M11 23l-3 4M25 13l3-4"/></svg>'
    },
    {
      id: 'allihn_condenser', name: '球形回流冷凝管', category: 'apparatus', kind: 'condenser',
      shape: 'allihn', capacity: 0, tareMass: 215.0, w: 66, h: 162,
      desc: '立式多球泡回流冷凝管，高效有机合成回流冷却',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="13" y="5" width="10" height="26" rx="1"/><circle cx="18" cy="11" r="3"/><circle cx="18" cy="18" r="3"/><circle cx="18" cy="25" r="3"/><path d="M13 9H9M23 27h4"/></svg>'
    },
    {
      id: 'graham_condenser', name: '蛇形盘管冷凝管', category: 'apparatus', kind: 'condenser',
      shape: 'graham', capacity: 0, tareMass: 230.0, w: 66, h: 162,
      desc: '内置螺旋玻璃蛇形冷却盘管，超大换热面积',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="12" y="5" width="12" height="26" rx="1"/><path d="M18 5c4 2-4 5 0 7s-4 5 0 7-4 5 0 7v5"/></svg>'
    },
    {
      id: 'kipps_apparatus', name: '启普发生器', category: 'apparatus', kind: 'vessel',
      shape: 'kipps', capacity: 300, tareMass: 680.0, w: 96, h: 174,
      desc: '经典三球式固液制气装置（加酸+锌/大理石即可持续制气）',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="18" cy="9" r="5"/><circle cx="18" cy="19" r="6"/><ellipse cx="18" cy="29" rx="7" ry="4"/><path d="M24 19h7"/></svg>'
    },
    {
      id: 'soxhlet_extractor', name: '索氏提取器', category: 'apparatus', kind: 'vessel',
      shape: 'soxhlet', capacity: 150, tareMass: 310.0, w: 86, h: 168,
      desc: '有机固体连续回流萃取装置（带虹吸管与蒸汽旁管）',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="13" y="8" width="10" height="18" rx="1"/><path d="M13 24c-4 0-4-12 0-12M23 11c4 0 4 14 0 14M16 26v6h4v-6"/></svg>'
    },
    {
      id: 'chromatography_column', name: '硅胶层析柱', category: 'apparatus', kind: 'burette',
      shape: 'chromcol', capacity: 120, tareMass: 185.0, w: 58, h: 186,
      desc: '柱色谱分离装置，内置硅胶固定相与四氟放液旋塞',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 4h8v22l-4 6-4-6V4z"/><path d="M14 14h8M14 20h8M11 26h14"/></svg>'
    },
    {
      id: 'rotovap', name: '旋转蒸发仪', category: 'apparatus', kind: 'rotovap',
      shape: 'rotovap', capacity: 0, tareMass: 3200.0, w: 146, h: 154,
      desc: '开启后斜置烧瓶旋转并负压高效蒸发浓缩相邻容器溶剂',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 31h20M18 31V7"/><circle cx="11" cy="23" r="5"/><path d="M15 19l9-9"/><circle cx="26" cy="23" r="4"/></svg>'
    },
    {
      id: 'desiccator', name: '真空玻璃干燥器', category: 'apparatus', kind: 'cooler',
      shape: 'desiccator', capacity: 0, tareMass: 1450.0, w: 124, h: 98,
      desc: '厚壁磨砂穹盖，底部铺蓝色变色硅胶与白瓷隔板',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 16c1-6 6-9 11-9s10 3 11 9H7z"/><path d="M16 7a2 2 0 1 1 4 0"/><path d="M8 16l2 14h16l2-14"/><path d="M10 23h16"/></svg>'
    },
    {
      id: 'gas_syringe', name: '100 mL 气体注射器', category: 'apparatus', kind: 'gassyringe',
      shape: 'gassyringe', capacity: 100, tareMass: 76.0, w: 108, h: 48,
      desc: '拖近产气容器口收集并读取实时气体体积 (mL)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="10" y="13" width="16" height="10"/><path d="M4 18h6M26 18h6M32 14v8M14 13v4M18 13v4M22 13v4"/></svg>'
    },

    // ==================== 八、移液、过滤与干燥辅助 (+4种) ====================
    {
      id: 'volumetric_pipette', name: '25 mL 大肚移液管', category: 'transfer', kind: 'dropper',
      shape: 'volpipette', capacity: 25, tareMass: 26.0, w: 32, h: 146,
      desc: '配红色洗耳球，精密定量移取 25 mL 溶液',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M17 4h2v9c2.5 1.5 2.5 7.5 0 9v10h-2V22c-2.5-1.5-2.5-7.5 0-9V4z"/></svg>'
    },
    {
      id: 'glass_funnel', name: '玻璃过滤漏斗 (带滤纸)', category: 'transfer', kind: 'funnel',
      shape: 'funnel', capacity: 0, tareMass: 44.0, w: 72, h: 106,
      desc: '拖至含沉淀的容器上方松开，立即完成过滤分离沉淀与滤液！',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 8h24L20 20v11l-4-2v-9L6 8z"/></svg>'
    },
    {
      id: 'thistle_funnel', name: '长颈漏斗', category: 'transfer', kind: 'funnel',
      shape: 'thistle', capacity: 0, tareMass: 36.0, w: 48, h: 136,
      desc: '细长管口加液漏斗，也可用于快速过滤分离',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M11 6h14l-5 8v18h-4V14l-5-8z"/></svg>'
    },
    {
      id: 'drying_tube', name: '球形气体干燥管', category: 'apparatus', kind: 'tool_static',
      shape: 'dryingtube', capacity: 0, tareMass: 42.0, w: 94, h: 48,
      desc: '内置无水氯化钙/碱石灰颗粒的气体除湿净化管',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 18h6a6 6 0 1 1 12 0h10"/><circle cx="16" cy="18" r="1.5" fill="currentColor"/><circle cx="19" cy="16" r="1.2" fill="currentColor"/></svg>'
    },

    // ==================== 九、极端热工、超声、低温与光学设备 (+6种) ====================
    {
      id: 'water_bath', name: '数显恒温水浴锅', category: 'thermal', kind: 'waterbath',
      shape: 'waterbath', capacity: 0, tareMass: 2400.0, w: 134, h: 72,
      desc: '不锈钢控温水浴槽 (30–98°C)，放入容器精准恒温水浴加热',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="13" width="28" height="16" rx="2"/><path d="M9 13v-2h18v2M10 21h9v4h-9z"/><circle cx="26" cy="23" r="2"/></svg>'
    },
    {
      id: 'muffle_furnace', name: '高温马弗炉 (1000°C)', category: 'thermal', kind: 'furnace',
      shape: 'furnace', capacity: 0, tareMass: 8500.0, w: 138, h: 112,
      desc: '最高 980°C 高温电阻炉，放上坩埚可煅烧 CaCO₃、HgO 等难分解物！',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="6" width="26" height="24" rx="2"/><rect x="10" y="11" width="16" height="10" rx="1"/><path d="M10 25h8M22 25h4"/></svg>'
    },
    {
      id: 'ultrasonic_cleaner', name: '超声波清洗/分散仪', category: 'thermal', kind: 'ultrasonic',
      shape: 'ultrasonic', capacity: 0, tareMass: 2600.0, w: 132, h: 70,
      desc: '40 kHz 高频超声空化浴槽，瞬间极速溶解并震散结块沉淀',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="12" width="26" height="17" rx="2"/><path d="M10 18c2-2 4 2 6 0s4 2 6 0 4 2 4 0M10 24h16"/></svg>'
    },
    {
      id: 'vortex_mixer', name: '高频漩涡振荡器', category: 'thermal', kind: 'vortex',
      shape: 'vortex', capacity: 0, tareMass: 1450.0, w: 96, h: 72,
      desc: '3000 RPM 偏心橡胶杯口振荡仪，放上容器瞬间强漩涡混匀',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 9h10l-1 5H14l-1-5z"/><rect x="7" y="14" width="22" height="15" rx="3"/><circle cx="18" cy="22" r="3"/></svg>'
    },
    {
      id: 'dewar_flask', name: '液氮深冷杜瓦瓶 (-78°C)', category: 'thermal', kind: 'cryo',
      shape: 'dewar', capacity: 0, tareMass: 1380.0, w: 102, h: 112,
      desc: '不锈钢真空绝热杜瓦瓶，持续溢冷雾并将附近容器急冷至 -78°C！',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="10" y="9" width="16" height="22" rx="3"/><path d="M13 9V6h10v3M10 15h16"/></svg>'
    },
    {
      id: 'uv_lamp', name: '365 nm 紫外荧光分析灯', category: 'thermal', kind: 'uvlamp',
      shape: 'uvlamp', capacity: 0, tareMass: 820.0, w: 112, h: 122,
      desc: '开启后投射 365 nm 紫外紫光，照亮荧光试剂与鲁米诺反应',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 30h12M14 30V10h12v5H14"/><path d="M18 18l-2 5M22 18v5M26 18l2 5"/></svg>'
    },

    // ==================== 十、精密分析仪器与台面辅助工具 (+7种) ====================
    {
      id: 'spectrophotometer', name: '紫外-可见分光光度计', category: 'measure', kind: 'spectro',
      shape: 'spectro', capacity: 0, tareMass: 4200.0, w: 146, h: 86,
      desc: '自动测定邻近有色溶液的比尔-朗伯吸光度 Abs 与 λ_max (nm)！',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="10" width="28" height="18" rx="2"/><rect x="8" y="14" width="12" height="7"/><path d="M23 14h5v10h-5z"/></svg>'
    },
    {
      id: 'melting_point', name: '数字熔点测定仪', category: 'measure', kind: 'tool_static',
      shape: 'meltingpoint', capacity: 0, tareMass: 1850.0, w: 112, h: 98,
      desc: '配备放大目镜与控温加热块，测定有机晶体精确熔程',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="16" width="24" height="13" rx="2"/><circle cx="18" cy="11" r="4"/><path d="M18 15v1M11 22h14"/></svg>'
    },
    {
      id: 'microscope', name: '双目光学显微镜', category: 'measure', kind: 'tool_static',
      shape: 'microscope', capacity: 0, tareMass: 3400.0, w: 98, h: 148,
      desc: '实验室金属双目显微镜，用于观察结晶体形貌与微观结构',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 31h20M18 31v-5M11 23h14"/><path d="M22 26c4-4 4-13-2-17l-5 9"/><path d="M16 5l4 3"/></svg>'
    },
    {
      id: 'gas_sensor', name: '数字气体浓度传感器', category: 'measure', kind: 'probe_gas',
      shape: 'gassensor', capacity: 0, tareMass: 65.0, w: 42, h: 124,
      desc: '移近产气容器口实时检测逸出气体种类与流速 (mL/s)',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="10" y="4" width="16" height="11" rx="1.5"/><path d="M18 15v12"/><circle cx="18" cy="29" r="3"/></svg>'
    },
    {
      id: 'tube_rack', name: '6 孔实木试管架', category: 'tool', kind: 'tool_static',
      shape: 'tuberack', capacity: 0, tareMass: 240.0, w: 142, h: 72,
      desc: '双层胡桃实木 6 孔标准试管陈列架',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 12h26M5 27h26M8 12v15M28 12v15M13 9v18M18 9v18M23 9v18"/></svg>'
    },
    {
      id: 'spatula', name: '不锈钢双头药匙', category: 'tool', kind: 'rod',
      shape: 'spatula', capacity: 0, tareMass: 16.0, w: 26, h: 126,
      desc: '实验室固体药品取样与搅拌金属药匙',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="25" y1="8" x2="11" y2="28"/><ellipse cx="10" cy="29" rx="3" ry="1.5" transform="rotate(-35 10 29)"/></svg>'
    },
    {
      id: 'crucible_tongs', name: '不锈钢坩埚钳', category: 'tool', kind: 'rod',
      shape: 'tongs', capacity: 0, tareMass: 72.0, w: 46, h: 126,
      desc: '高温夹持坩埚、蒸发皿与金属片专用长臂金属钳',
      svg: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 30l6-12 6 12M18 18l-5-11c2-2 8-2 10 0l-5 11z"/></svg>'
    }
  ];

  const EQUIPMENT_MAP = {};
  EQUIPMENT.forEach((e) => { EQUIPMENT_MAP[e.id] = e; });

  ChemLab.EQUIPMENT = EQUIPMENT;
  ChemLab.EQUIPMENT_MAP = EQUIPMENT_MAP;
})(window);
