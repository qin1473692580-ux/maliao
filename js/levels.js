/* 关卡数据：用搭建器 API 程序化生成瓦片地图，保证几何一致性
 * 字符含义：
 *   X 地面  # 石块  B 砖块  ? 金币问号砖  M 蘑菇问号砖
 *   { } [ ] 水管    ~ 单向平台   o 金币
 *   E 板栗怪  S 尖刺怪  @ 出生点  g 旗杆
 */
(() => {
  'use strict';

  function build(width, fn) {
    const g = Array.from({ length: 15 }, () => Array(width).fill(' '));
    const set = (c, r, ch) => {
      if (c >= 0 && c < width && r >= 0 && r < 15) g[r][c] = ch;
    };
    const api = {
      set,
      ground(c0, c1) { for (let c = c0; c <= c1; c++) { set(c, 13, 'X'); set(c, 14, 'X'); } },
      gap(c0, c1)    { for (let c = c0; c <= c1; c++) { set(c, 13, ' '); set(c, 14, ' '); } },
      fill(c0, c1, r, ch) { for (let c = c0; c <= c1; c++) set(c, r, ch); },
      // 从地面(13行)向上堆 h 格石块
      col(c, h, ch = '#') { for (let i = 0; i < h; i++) set(c, 12 - i, ch); },
      pipe(c, h) {
        const rt = 13 - h;
        set(c, rt, '{'); set(c + 1, rt, '}');
        for (let r = rt + 1; r <= 12; r++) { set(c, r, '['); set(c + 1, r, ']'); }
      },
      coins(c0, c1, r)  { for (let c = c0; c <= c1; c++) set(c, r, 'o'); },
      plat(c0, c1, r)   { for (let c = c0; c <= c1; c++) set(c, r, '~'); },
      bricks(c0, c1, r) { for (let c = c0; c <= c1; c++) set(c, r, 'B'); },
      q(c, r)    { set(c, r, '?'); },
      mush(c, r) { set(c, r, 'M'); },
      // standR = 敌人脚下所站方块的行号（默认站在地面 13 行上）
      goomba(c, standR = 13) { set(c, standR - 1, 'E'); },
      spiky(c, standR = 13)  { set(c, standR - 1, 'S'); },
      player(c) { set(c, 12, '@'); },
      flag(c)   { set(c, 12, 'g'); },
    };
    fn(api);
    return g.map(r => r.join(''));
  }

  window.LEVELS = [
    {
      name: '绿野平原', time: 240, theme: 'day',
      rows: build(170, a => {
        a.ground(0, 169);
        a.player(3);
        a.coins(8, 11, 10);
        // 第一组问号砖
        a.set(15, 9, 'B'); a.q(16, 9); a.mush(17, 9); a.q(18, 9); a.set(19, 9, 'B');
        a.goomba(22);
        a.pipe(26, 2);
        a.goomba(31);
        a.pipe(33, 3);
        a.gap(40, 42); a.coins(40, 42, 9);
        a.goomba(47);
        a.bricks(52, 56, 9); a.q(54, 9);
        a.goomba(54); a.goomba(57);
        // 双阶梯 + 小深坑
        a.col(60, 1); a.col(61, 2); a.col(62, 3); a.col(63, 4);
        a.gap(64, 65);
        a.col(66, 4); a.col(67, 3); a.col(68, 2); a.col(69, 1);
        a.pipe(74, 2);
        a.spiky(78);
        // 单向平台区
        a.plat(80, 83, 9); a.coins(81, 82, 7);
        a.goomba(85);
        a.plat(86, 89, 7); a.coins(86, 89, 5); a.q(88, 4);
        a.goomba(90);
        a.plat(92, 95, 9); a.coins(93, 94, 7);
        a.goomba(96);
        a.gap(100, 103); a.coins(100, 103, 9);
        a.bricks(106, 110, 9); a.mush(108, 9);
        a.goomba(109); a.goomba(112);
        a.pipe(118, 3);
        a.gap(126, 129); a.coins(126, 129, 9);
        a.coins(133, 138, 8); a.goomba(134); a.goomba(137);
        // 终点大阶梯 + 旗杆
        for (let i = 0; i < 8; i++) a.col(141 + i, i + 1);
        a.flag(153);
      }),
    },
    {
      name: '星夜砖桥', time: 240, theme: 'night',
      rows: build(180, a => {
        a.ground(0, 179);
        a.player(3);
        a.gap(13, 15);
        a.spiky(20);
        a.pipe(26, 2);
        a.gap(28, 30);
        a.set(33, 9, 'B'); a.q(34, 9); a.set(35, 9, 'B');
        a.goomba(37); a.goomba(38);
        a.gap(41, 45); a.coins(42, 44, 9);
        // 砖桥（col 47 石阶上桥）
        a.col(47, 2);
        a.bricks(48, 56, 9); a.coins(49, 55, 8);
        a.goomba(50); a.goomba(53);
        a.pipe(60, 3);
        a.gap(62, 64);
        a.q(69, 9); a.mush(70, 9); a.q(71, 9);
        a.goomba(72);
        a.spiky(75);
        // 深渊单向平台阵
        a.gap(78, 97);
        a.plat(79, 81, 9); a.coins(79, 81, 7);
        a.plat(84, 86, 7); a.coins(84, 86, 5);
        a.plat(89, 91, 9); a.coins(89, 91, 7);
        a.plat(94, 96, 8); a.coins(94, 96, 6);
        a.goomba(101); a.goomba(104); a.goomba(107); a.coins(100, 108, 9);
        a.col(110, 1); a.col(111, 2); a.pipe(112, 4);
        a.gap(114, 118);
        a.bricks(121, 127, 9); a.q(124, 9);
        a.bricks(123, 125, 5); a.coins(123, 125, 4);
        a.goomba(122); a.spiky(126);
        a.gap(131, 134); a.coins(131, 134, 9);
        a.spiky(138);
        a.col(144, 1); a.col(145, 2); a.col(146, 3); a.col(147, 4);
        for (let i = 0; i < 8; i++) a.col(151 + i, i + 1);
        a.flag(164);
      }),
    },
    {
      name: '黄昏要塞', time: 280, theme: 'dusk',
      rows: build(190, a => {
        a.ground(0, 189);
        a.player(3);
        a.gap(11, 14);
        a.spiky(18); a.goomba(21);
        // 高空平台横渡深渊
        a.gap(23, 48);
        a.plat(24, 26, 10); a.coins(24, 26, 8);
        a.plat(29, 31, 8);  a.coins(29, 31, 6);
        a.plat(34, 36, 6);  a.coins(34, 36, 4);
        a.fill(39, 44, 6, '#'); a.spiky(41, 6);
        a.plat(46, 48, 9);  a.coins(46, 48, 7);
        a.pipe(52, 2); a.goomba(55); a.pipe(57, 3); a.spiky(60);
        a.gap(62, 66); a.coins(63, 65, 9);
        // 砖阵 + 桥上尖刺怪
        a.bricks(69, 77, 9); a.q(71, 9); a.mush(74, 9);
        a.goomba(70); a.goomba(73); a.goomba(76);
        a.spiky(75, 9);
        a.gap(81, 83);
        a.pipe(86, 2); a.col(89, 1); a.col(90, 2); a.pipe(91, 4); a.goomba(94); a.pipe(96, 2);
        // 浮岛跳跃
        a.gap(101, 118);
        a.ground(104, 105); a.ground(109, 110); a.ground(114, 115);
        a.coins(102, 103, 10); a.coins(107, 108, 10); a.coins(112, 113, 10); a.coins(117, 118, 10);
        a.q(121, 9); a.mush(123, 9);
        a.goomba(122); a.goomba(124); a.goomba(126); a.spiky(129);
        a.gap(133, 136); a.coins(133, 136, 9);
        // 高台守卫
        a.col(137, 1); a.col(138, 2); a.col(139, 3); a.col(140, 4);
        for (let c = 141; c <= 146; c++) a.col(c, 4);
        a.spiky(143, 9);
        a.col(147, 3); a.col(148, 2);
        a.gap(153, 156); a.coins(153, 156, 9);
        for (let i = 0; i < 8; i++) a.col(161 + i, i + 1);
        a.flag(174);
      }),
    },
  ];
})();
