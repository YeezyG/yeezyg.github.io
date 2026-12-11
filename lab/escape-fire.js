(function () {
  "use strict";

  var ROWS = 8;
  var COLS = 8;
  var DIRS = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  var CELL = {
    EMPTY: 0,
    FIRE: 1,
    WALL: 2,
    PERSON: 3,
    HOUSE: 4
  };

  var baseGrid = [];
  var fireTime = [];
  var escapePath = [];
  var maxStay = 0; // -1 = unreachable, Infinity = always safe, >= 0 = exact max wait
  var minutes = 0;
  var maxSlider = 0;
  var playTimer = null;

  var gridEl = document.getElementById("fire-grid");
  var sliderEl = document.getElementById("fire-slider");
  var timeEl = document.getElementById("fire-time");
  var marksEl = document.getElementById("fire-marks");
  var timelineEl = document.getElementById("fire-timeline");
  var playBtn = document.getElementById("btn-play");
  var resetBtn = document.getElementById("btn-reset");
  var clearWallsBtn = document.getElementById("btn-clear-walls");

  var resultCard = document.getElementById("fire-result");
  var heroValue = document.getElementById("fire-hero-value");
  var heroUnit = document.getElementById("fire-hero-unit");
  var heroJudge = document.getElementById("fire-hero-judge");
  var heroSub = document.getElementById("fire-hero-sub");
  var statStay = document.getElementById("stat-stay");
  var statSteps = document.getElementById("stat-steps");
  var statWalls = document.getElementById("stat-walls");

  var cellButtons = [];

  function calculateFireCount(rows, cols) {
    var maxLength = Math.max(rows, cols);
    return Math.floor(maxLength / 6) + 1;
  }

  function createEmptyGrid() {
    var g = [];
    for (var r = 0; r < ROWS; r++) {
      var row = [];
      for (var c = 0; c < COLS; c++) {
        row.push(CELL.EMPTY);
      }
      g.push(row);
    }
    g[0][0] = CELL.PERSON;
    g[ROWS - 1][COLS - 1] = CELL.HOUSE;
    return g;
  }

  function randomizeBoard() {
    stopPlayback();
    baseGrid = createEmptyGrid();
    var count = calculateFireCount(ROWS, COLS);
    var placed = 0;
    while (placed < count) {
      var r = Math.floor(Math.random() * ROWS);
      var c = Math.floor(Math.random() * COLS);
      if (baseGrid[r][c] === CELL.EMPTY) {
        baseGrid[r][c] = CELL.FIRE;
        placed++;
      }
    }
    minutes = 0;
    recompute();
    render();
  }

  function clearWalls() {
    stopPlayback();
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        if (baseGrid[r][c] === CELL.WALL) {
          baseGrid[r][c] = CELL.EMPTY;
        }
      }
    }
    minutes = 0;
    recompute();
    render();
  }

  function computeFireTime(grid) {
    var dist = [];
    var queue = [];
    for (var r = 0; r < ROWS; r++) {
      var row = [];
      for (var c = 0; c < COLS; c++) {
        if (grid[r][c] === CELL.FIRE) {
          row.push(0);
          queue.push([r, c]);
        } else {
          row.push(Infinity);
        }
      }
      dist.push(row);
    }

    var head = 0;
    while (head < queue.length) {
      var cur = queue[head++];
      var cr = cur[0];
      var cc = cur[1];
      var nextT = dist[cr][cc] + 1;
      for (var d = 0; d < DIRS.length; d++) {
        var nr = cr + DIRS[d][0];
        var nc = cc + DIRS[d][1];
        if (
          nr >= 0 &&
          nr < ROWS &&
          nc >= 0 &&
          nc < COLS &&
          grid[nr][nc] !== CELL.WALL &&
          dist[nr][nc] === Infinity
        ) {
          dist[nr][nc] = nextT;
          queue.push([nr, nc]);
        }
      }
    }
    return dist;
  }

  function findSafePath(grid, fTime, waitMinutes) {
    if (waitMinutes >= fTime[0][0]) {
      return null;
    }

    var visited = [];
    var parent = [];
    for (var r = 0; r < ROWS; r++) {
      visited.push(new Array(COLS).fill(false));
      parent.push(new Array(COLS).fill(null));
    }

    var queue = [[0, 0, waitMinutes]];
    visited[0][0] = true;
    var head = 0;

    while (head < queue.length) {
      var cur = queue[head++];
      var cr = cur[0];
      var cc = cur[1];
      var ct = cur[2];

      if (cr === ROWS - 1 && cc === COLS - 1) {
        var path = [];
        var p = [cr, cc];
        while (p) {
          path.push(p);
          p = parent[p[0]][p[1]];
        }
        path.reverse();
        return path;
      }

      var nt = ct + 1;
      for (var d = 0; d < DIRS.length; d++) {
        var nr = cr + DIRS[d][0];
        var nc = cc + DIRS[d][1];
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) {
          continue;
        }
        if (visited[nr][nc] || grid[nr][nc] === CELL.WALL) {
          continue;
        }
        var isHouse = nr === ROWS - 1 && nc === COLS - 1;
        if (isHouse ? nt <= fTime[nr][nc] : nt < fTime[nr][nc]) {
          visited[nr][nc] = true;
          parent[nr][nc] = [cr, cc];
          queue.push([nr, nc, nt]);
        }
      }
    }
    return null;
  }

  function recompute() {
    fireTime = computeFireTime(baseGrid);
    var zeroPath = findSafePath(baseGrid, fireTime, 0);
    if (!zeroPath) {
      maxStay = -1;
      escapePath = [];
      var maxReachableFire = 0;
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          if (fireTime[r][c] !== Infinity && fireTime[r][c] > maxReachableFire) {
            maxReachableFire = fireTime[r][c];
          }
        }
      }
      maxSlider = Math.max(1, maxReachableFire);
      return;
    }

    var alwaysSafePath = findSafePath(baseGrid, fireTime, ROWS * COLS);
    if (alwaysSafePath) {
      maxStay = Infinity;
      escapePath = alwaysSafePath;
      maxSlider = Math.max(1, escapePath.length - 1);
      return;
    }

    var lo = 0;
    var hi = ROWS * COLS;
    var bestPath = zeroPath;
    while (lo < hi) {
      var mid = Math.floor((lo + hi + 1) / 2);
      var candidate = findSafePath(baseGrid, fireTime, mid);
      if (candidate) {
        lo = mid;
        bestPath = candidate;
      } else {
        hi = mid - 1;
      }
    }
    maxStay = lo;
    escapePath = bestPath;
    maxSlider = maxStay + escapePath.length - 1;
  }

  function countWalls() {
    var count = 0;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        if (baseGrid[r][c] === CELL.WALL) {
          count++;
        }
      }
    }
    return count;
  }

  function buildGridDOM() {
    gridEl.replaceChildren();
    cellButtons = [];
    for (var r = 0; r < ROWS; r++) {
      var rowBtns = [];
      for (var c = 0; c < COLS; c++) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fire-cell";
        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.setAttribute("aria-label", "第 " + (r + 1) + " 行第 " + (c + 1) + " 列");
        btn.addEventListener("click", onCellClick);
        gridEl.appendChild(btn);
        rowBtns.push(btn);
      }
      cellButtons.push(rowBtns);
    }
  }

  function onCellClick(event) {
    if (minutes !== 0) {
      return;
    }
    var btn = event.currentTarget;
    var r = Number(btn.dataset.row);
    var c = Number(btn.dataset.col);
    if (baseGrid[r][c] === CELL.EMPTY) {
      baseGrid[r][c] = CELL.WALL;
    } else if (baseGrid[r][c] === CELL.WALL) {
      baseGrid[r][c] = CELL.EMPTY;
    } else {
      return;
    }
    recompute();
    render();
  }

  function renderMarks() {
    marksEl.replaceChildren();
    var marks = [{ val: 0, text: "0 min", cls: "is-start" }];
    if (maxStay > 0 && maxStay !== Infinity && maxStay < maxSlider) {
      marks.push({ val: maxStay, text: "Max (" + maxStay + ")", cls: "is-key" });
    }
    if (maxStay === -1) {
      marks.push({ val: maxSlider, text: maxSlider + " min", cls: "is-end" });
    } else {
      marks.push({ val: maxSlider, text: "抵达 (" + maxSlider + ")", cls: "is-end" });
    }

    marks.forEach(function (mark) {
      var span = document.createElement("span");
      span.className = "fire-mark " + mark.cls;
      if (mark.cls === "is-key" && maxSlider > 0) {
        span.style.left = ((mark.val / maxSlider) * 100).toFixed(2) + "%";
      }
      span.textContent = mark.text;
      marksEl.appendChild(span);
    });
  }

  function render() {
    var pathSet = {};
    if (minutes === 0 && escapePath.length > 0) {
      for (var i = 1; i < escapePath.length - 1; i++) {
        pathSet[escapePath[i][0] + "," + escapePath[i][1]] = true;
      }
    }

    var personPos = [0, 0];
    if (maxStay === Infinity && escapePath.length > 0) {
      personPos = escapePath[Math.min(minutes, escapePath.length - 1)];
    } else if (maxStay >= 0 && escapePath.length > 0 && minutes > maxStay) {
      personPos = escapePath[Math.min(minutes - maxStay, escapePath.length - 1)];
    }
    var personAlive =
      maxStay !== -1 || minutes < fireTime[0][0];

    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var btn = cellButtons[r][c];
        var base = baseGrid[r][c];
        var isFire = fireTime[r][c] <= minutes;
        var isPerson = personAlive && personPos[0] === r && personPos[1] === c;
        var isHouse = r === ROWS - 1 && c === COLS - 1;
        var isWall = base === CELL.WALL;

        var cls = "fire-cell";
        var glyph = "";

        if (isWall) {
          cls += " is-wall";
        } else if (isPerson) {
          cls += " is-person";
          glyph = isHouse ? "✓" : "●";
        } else if (isFire) {
          cls += " is-fire";
          glyph = "🔥";
        } else if (isHouse) {
          cls += " is-house";
          glyph = "⌂";
        } else if (pathSet[r + "," + c]) {
          cls += " is-path-hint";
        }

        if (minutes === 0 && (base === CELL.EMPTY || base === CELL.WALL)) {
          cls += " is-editable";
        }

        btn.className = cls;
        btn.textContent = glyph;
      }
    }

    sliderEl.max = String(maxSlider);
    sliderEl.value = String(minutes);
    timeEl.textContent = minutes + " min";
    timelineEl.hidden = false;
    renderMarks();

    statWalls.textContent = countWalls() + " 块";

    if (maxStay === -1) {
      resultCard.dataset.tone = "loss";
      heroValue.textContent = "无法逃离";
      heroUnit.hidden = true;
      heroJudge.textContent = "火焰封死了去路";
      heroSub.textContent = "试试撤掉部分墙壁，或在关键路口放墙挡住火焰蔓延。";
      statStay.textContent = "不可达";
      statSteps.textContent = "—";
    } else if (maxStay === Infinity) {
      resultCard.dataset.tone = "profit";
      heroValue.textContent = "随时可走";
      heroUnit.hidden = true;
      heroJudge.textContent = "火焰已被完全隔断";
      heroSub.textContent = "当前墙壁完全挡住了火焰，不会蔓延到你的逃生路径上。";
      statStay.textContent = "无限等待";
      statSteps.textContent = (escapePath.length - 1) + " 步";
    } else {
      resultCard.dataset.tone = "profit";
      heroValue.textContent = String(maxStay);
      heroUnit.textContent = "分钟（最长可在起点停留）";
      heroUnit.hidden = false;
      heroJudge.textContent =
        maxStay === 0 ? "必须立刻出发" : "最多可等 " + maxStay + " 分钟再出发";
      heroSub.textContent =
        "拖动下方时间轴，或点击「演示逃生」观察火焰扩散和人员沿安全路线抵达安全屋。";
      statStay.textContent = maxStay + " 分钟";
      statSteps.textContent = (escapePath.length - 1) + " 步";
    }

    playBtn.textContent = playTimer ? "暂停演示" : "演示逃生";
  }

  function stopPlayback() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    if (playBtn) {
      playBtn.textContent = "演示逃生";
    }
  }

  function togglePlayback() {
    if (playTimer) {
      stopPlayback();
      return;
    }
    if (minutes >= maxSlider) {
      minutes = 0;
      render();
    }
    playTimer = setInterval(function () {
      if (minutes >= maxSlider) {
        stopPlayback();
        return;
      }
      minutes++;
      render();
    }, 420);
    playBtn.textContent = "暂停演示";
  }

  sliderEl.addEventListener("input", function () {
    stopPlayback();
    minutes = Number(sliderEl.value);
    render();
  });

  playBtn.addEventListener("click", togglePlayback);
  resetBtn.addEventListener("click", randomizeBoard);
  clearWallsBtn.addEventListener("click", clearWalls);

  buildGridDOM();
  randomizeBoard();
})();
