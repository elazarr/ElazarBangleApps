// @ts-check

// Load required modules
const locale = require("locale");
const weather = require('weather');

// Load fonts
require("Font7x11Numeric7Seg").add(Graphics);
require("FontDylex7x13").add(Graphics);
const FONT4DIGITS = "7x11Numeric7Seg:5";
const FONT4DIGITS_SMALL = "7x11Numeric7Seg:2";
const FONT4TEXT = "Dylex7x13:2"; // Font for generic free text (full ISO8859-1 support)
const FONT4TEXT_SMALL = "6x8:2"; // For calendar events (a little smaller)
const FONT4TEXT_BIG = "Dylex7x13:4"; // Font for generic free text (full ISO8859-1 support)

// Generic display locations
const LCD_CENTER_H = g.getWidth() / 2;
const LCD_CENTER_V = g.getHeight() / 2;
const LCD_TOP = 0;
const LCD_BOTTOM = g.getHeight();
const LCD_LEFT = 0;
const LCD_RIGHT = g.getWidth();
// Main time position
const TIME_POS_H = LCD_RIGHT;
const TIME_ALIGN_H = 1 // To the left from right side
const TIME_POS_V = LCD_CENTER_V + 20;
const TIME_ALIGN_V = 1 // Above given position
const TIME_SEP_POS_V = TIME_POS_V - 60;
// Position seconds at center dot
const SEC_POS_H = LCD_CENTER_H + 5;
const SEC_POS_V = LCD_CENTER_V - 20;
// const SEC_POS_V = LCD_CENTER_V - 13; // Bottom dot
// AM/PM inside left hour digit (would be at most '1' in 12H case)
const AMPM_POS_H = LCD_LEFT + 5;
const AMPM_ALIGN_H = -1;
const AMPM_POS_V = LCD_CENTER_V - 20;
const AMPM_ALIGN_V = 0;
// Position date below center
const DATE_POS_V = LCD_CENTER_V + 22;
const DATE_ALIGN_V = -1; // Flow below
// Position for events preview
const EVENT_FRAME_V = LCD_BOTTOM - 40;
const EVENT_NOW_POS_V = LCD_BOTTOM - 20;
const EVENT_NEXT_POS_V = LCD_BOTTOM - 2;
const EVENT_ALIGN_V = 1; // Above anchor
const EVENT_ALIGN_H = -1; // From left side to the right (negated for right-aligned scrolling title)
// Position for weather info
const WEATHER_POS_H = LCD_RIGHT;
const WEATHER_POS_V = LCD_TOP + 35;
const WEATHER_ICON_SIZE = 15;

// Context for calendar events preview
/** @type {string|undefined} */
var activeEventTitle;
/** @type {string|undefined} */
var nextEventTitle;
/** @type {number|undefined} */
var nextEventTime;
/** @type {number[]} */
var nextEventNotifMinutes = []; // Array of next event notification minutes
var eventTitleOffset = 0; // For vertical scroll state
var shouldScrollCalEvents = false; // True when at least one event title overflows LCD width
var isNotifActive = false;
/** @type {TimeoutId|undefined} */
var notifTimeoutId;

// Constants to define events preview window limit
// Since the preview only displays event hours
// we should limit the preview to next 23 hours
// to avoid confusion with events at the same hour
// but on the following day
const SEC_PER_HOUR = 60 * 60;
const EVENTS_PREVIEW_LIMIT = 23 * SEC_PER_HOUR; // 23 hours in seconds
const CAL_EVENT_NOTIF_TIMEOUT = 45 * 1000; // Timeout on calendar event notification

function drawWeather() {
  const w = weather.get();
  if (!w) {
    console.warn("Failed getting weather data");
    return;
  }
  g.clearRect(WEATHER_POS_H - WEATHER_ICON_SIZE - 4 * 12, WEATHER_POS_V - WEATHER_ICON_SIZE / 2,
    WEATHER_POS_H, WEATHER_POS_V + WEATHER_ICON_SIZE / 2);
  if (w.temp && (w.code || w.txt)) {
    weather.drawIcon(w, WEATHER_POS_H - WEATHER_ICON_SIZE, WEATHER_POS_V, WEATHER_ICON_SIZE);
    const t = locale.temp(w.temp - 273.15);  // applies conversion
    g.setFont(FONT4TEXT).setFontAlign(1, 0).setColor(0, 0, 0);
    g.drawString(t, WEATHER_POS_H - WEATHER_ICON_SIZE - 15, WEATHER_POS_V, true);
  } else {
    console.warn("Weather data is partial: w =", w);
  }
}

/** Draw an event (agenda) item line
 *  Handle horizontal scrolling of the event title
 * @param {string} prefixStr
 * @param {string} titleStr
 * @param {number} verticalPos
 * @param {number} vScrollOffset
 * @returns {boolean} - true if the title overflows screen width
 */
function drawEventLine(prefixStr, titleStr, verticalPos, vScrollOffset) {
  const prefixWidth = g.stringWidth(prefixStr);
  const titleWidth = g.stringWidth(titleStr);
  const isOverflow = (prefixWidth + titleWidth) > g.getWidth();
  const titleScrollOffset = isOverflow ? vScrollOffset % titleWidth : 0;
  // titleScrollOffset would be 0 if title fits, i.e., no need for horizontal scrolling
  const titleRightSide = prefixWidth + titleWidth - titleScrollOffset;
  // Draw the title right-aligned at calculated offset
  g.setFontAlign(-EVENT_ALIGN_H, EVENT_ALIGN_V).drawString(titleStr, titleRightSide, verticalPos, true);
  // then mask scrolled-left part with the prefix
  g.setFontAlign(EVENT_ALIGN_H, EVENT_ALIGN_V).drawString(prefixStr, LCD_LEFT, verticalPos, true);
  return isOverflow;
}

/** Draw active and upcoming calendar events
 *  The event title would have horizontal offset of vScrollOffset for scroll effect
 * @param {number} vScrollOffset - vertical offset for scroll effect
 * @returns {boolean} - true if any event title overflows screen width
 */
function drawCalEvents(vScrollOffset) {
  g.setColor(0, 0, 0); // black
  g.drawLine(LCD_LEFT, EVENT_FRAME_V, LCD_RIGHT, EVENT_FRAME_V); // Separator line at top of events section
  g.clearRect(LCD_LEFT, EVENT_FRAME_V + 2, LCD_RIGHT, LCD_BOTTOM); // Clear current event data before refreshing
  g.setFont(FONT4TEXT_SMALL);
  let isOverflow = false;
  if (activeEventTitle) {
    //console.log("Drawing active event");
    isOverflow = drawEventLine("Now:", activeEventTitle, EVENT_NOW_POS_V, vScrollOffset);
  }
  if (nextEventTitle && nextEventTime) {
    //console.log("Drawing next event");
    // Convert event timestamp in Unix Epoch seconds
    // to Date(epoch millisec) then use locale.time
    // to get current time without seconds
    const startDate = new Date(nextEventTime * 1000);
    const timeStr = locale.time(startDate, 1);
    const ampm = locale.is12Hours() ? locale.meridian(startDate)[0] : "";
    const nextEventTimeStr = `${ampm}${timeStr}:`;
    isOverflow = drawEventLine(nextEventTimeStr, nextEventTitle, EVENT_NEXT_POS_V, vScrollOffset) || isOverflow;
  }
  return isOverflow;
}

function cancelNotifPrompt() {
  if (notifTimeoutId) {
    clearTimeout(notifTimeoutId);
    notifTimeoutId = undefined;
  }
  if (isNotifActive) {
    isNotifActive = false;
    E.showPrompt();
  }
}

/** Handle notification about upcoming next event
 *  @returns {boolean} - `true` if a notification was initiated
 */
function handleNextEventNotif() {
  if (!nextEventTitle || !nextEventTime)
    return false;
  const minuteAccuracySeconds = 10; // Accuracy in seconds of minutes calculation to compensate for "late notification"
  const minutes2Next = Math.floor((nextEventTime - getTime() + minuteAccuracySeconds) / 60);
  //console.log(`handleCalNotif: now=${getTime()} , next=${nextEventTime} , notifs=${nextEventNotifMinutes} , min2next=${minutes2Next}`)
  // Clear notification minutes that already passed to get relevant notification minutes
  while (nextEventNotifMinutes[0] && nextEventNotifMinutes[0] > minutes2Next)
    nextEventNotifMinutes.shift();
  if (nextEventNotifMinutes[0] && nextEventNotifMinutes[0] == minutes2Next) { // Show notification?
    nextEventNotifMinutes.shift(); // Clear snooze minutes currently used
    disableClock(); // Avoid clock drawn while notification prompt appears
    Bangle.buzz(250);
    isNotifActive = true;
    // Set timeout in case "Ok" is not pressed within timeout
    notifTimeoutId = setTimeout(() => {
      if (!isNotifActive)
        return;
      cancelNotifPrompt();
      if (!isChargingModeActive) {
        enableClock();
      }
    }, CAL_EVENT_NOTIF_TIMEOUT);
    const buttons = nextEventNotifMinutes[0] ? { "OK": 0, "Snooze": 1 } : { "OK": 0 };
    // On last notification don't show "Snooze" option
    E.showPrompt(nextEventTitle, { title: `In ${minutes2Next} min.`, buttons })
      .then((v) => {
        if (!isNotifActive)
          return;
        isNotifActive = false;
        if (notifTimeoutId) {
          clearTimeout(notifTimeoutId);
          notifTimeoutId = undefined;
        }
        if (v == 0) { // "OK" clicked - Dismiss any remaining notifications
          nextEventNotifMinutes = [];
        }
        if (!isChargingModeActive) {
          enableClock();
        }
      });
    return true;
  }
  return false;
}

//const TEST_START_TIME = getTime(); //TEST

/**
 * An Android calendar event, as written by Gadgetbridge
 * @typedef {Object} AndroidCalendarEvent
 * @property {string} title - Event title as shown in the preview
 * @property {number} timestamp - Event start time, Unix epoch seconds
 * @property {number} durationInSeconds - Event length in seconds
 */

// Update calendar events from Android calendar, if available
function updateCalEvents() {
  // Clear previous events strings
  activeEventTitle = undefined;
  nextEventTitle = undefined;
  const prevNextEventTime = nextEventTime; // Save to test if to re-arm notifications
  nextEventTime = undefined;
  // readJSON() is typed as returning `unknown`
  /** @type {AndroidCalendarEvent[]|{events: AndroidCalendarEvent[]}} */
  var calendar = /** @type {any} */ (require("Storage").readJSON("android.calendar.json", true));
  if (!calendar) {
    console.warn("Could not fetch Android calendar data");
    return;
  }
  // Gadgetbridge normally writes a plain array, but tolerate an
  // object wrapper (eg. { events: [...] }) just in case.
  if (!Array.isArray(calendar)) {
    if (Array.isArray(calendar.events)) {
      calendar = calendar.events;
    } else {
      console.warn("Unexpected Android calendar data format");
      return;
    }
  }
  if (calendar.length === 0) {
    console.warn("Calendar is empty");
    return;
  }
  // Scan events to find active and upcoming (next) event
  const now = getTime();
  const previewHorizon = now + EVENTS_PREVIEW_LIMIT;
  for (const e of calendar) {
    const startTime = e.timestamp;
    const endTime = startTime + e.durationInSeconds;
    var activeEndTime; // Save end time of selected active event
    if (!activeEventTitle || (activeEndTime && endTime < activeEndTime)) {
      // Look for active event if not found, yet,
      // or if there is a shorter event that is active now
      // (to handle case of events with long-span that has
      // focused short events within their time span)
      if (now >= startTime && now < endTime) {
        activeEventTitle = e.title;
        activeEndTime = endTime;
        continue; // Cannot be "next"
      }
    }
    if (!nextEventTitle || (nextEventTime && startTime < nextEventTime)) {
      // If no upcoming event, yet,
      // or this event starts before previously set next event
      // (this sets next and the earliest in the future)
      if ((startTime > now) && (startTime < previewHorizon)) {
        // This event has not stared, yet, and not too far.
        nextEventTitle = e.title;
        nextEventTime = startTime; // Save for testing against other events in the future
      }
    }
  }
  //nextEventTitle = "Test event 123"; //TEST
  //nextEventTime = TEST_START_TIME + 60*5 - 1; //TEST
  if (nextEventTime && prevNextEventTime != nextEventTime) { // New next event time
    // Rearm notification snooze series for new "next event"
    nextEventNotifMinutes = [5, 3, 1];
  }
}

/**
 * Draw main clock components: current time (no sec.) + date
 * @param {Date} curd
 */
function drawClock(curd) {
  var timeStr = locale.time(curd, 1 /*omit seconds*/);
  var ampmStr = locale.meridian(curd).toUpperCase();

  g.setColor(0, 0, 0); // black
  g.drawLine(LCD_LEFT, TIME_SEP_POS_V, LCD_RIGHT, TIME_SEP_POS_V); // separator
  // draw the current time (4x size 7 segment)
  g.setFont(FONT4DIGITS).setFontAlign(TIME_ALIGN_H, TIME_ALIGN_V);
  g.drawString(timeStr, TIME_POS_H, TIME_POS_V, true /*clear background*/);
  // draw the meridian (am/pm)
  g.setFont(FONT4TEXT_SMALL).setFontAlign(AMPM_ALIGN_H, AMPM_ALIGN_V);
  g.drawString(ampmStr, AMPM_POS_H, AMPM_POS_V, true /*clear background*/);

  // draw the date, in a normal font
  const dayStr = `${locale.dow(curd).slice(0, 3)}.`
  g.setFont(FONT4TEXT);
  // Push day to the left
  g.setFontAlign(-1, DATE_ALIGN_V).drawString(dayStr, LCD_LEFT + 1, DATE_POS_V, true /*clear background*/);
  const dateStr = `${curd.getDate()}/${curd.getMonth() + 1}/${curd.getFullYear().toString().slice(2,)}`;
  // Push date to the right
  g.setFontAlign(1, DATE_ALIGN_V).drawString(dateStr, LCD_RIGHT - 1, DATE_POS_V, true /*clear background*/);
}

/** Update just the seconds
 *  Invoked only when clock is unlocked
 * @param {Date} curd
 */
function updateSeconds(curd) {
  var secondsStr = curd.getSeconds().toString().padStart(2, 0);
  g.setFont(FONT4DIGITS_SMALL).setFontAlign(0, 0).setColor(0, 0, 0);
  g.drawString(secondsStr, SEC_POS_H, SEC_POS_V, true /*clear background*/);
}

// Global context for clock updates
var isClockEnabled = false; // Set to 'false' when showing notifications or charging
/** @type {TimeoutId|undefined} */
var clockUpdateTimeout; // Handle of setTimeout() for next clock update
/** @type {number|undefined} */
var lastDrawnMinute; // Last minute index drawn by full clock redraw

// Schedule next clock update: at start of next minute when locked, or next second when unlocked
function scheduleNextClockUpdate() {
  if (clockUpdateTimeout) {
    clearTimeout(clockUpdateTimeout);
    clockUpdateTimeout = undefined;
  }
  if (!isClockEnabled)
    return;
  const now = new Date();
  let delayMs;
  if (Bangle.isLocked()) {
    delayMs = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
    if (delayMs <= 0)
      delayMs += 60000;
  } else {
    delayMs = 1000 - now.getMilliseconds();
    if (delayMs <= 0)
      delayMs += 1000;
  }
  clockUpdateTimeout = setTimeout(() => {
    clockUpdateTimeout = undefined;
    updateClock(false);
  }, delayMs);
}

/**
 * Update the clock
 * @param {boolean} forceDrawAll 
 */
function updateClock(forceDrawAll) {
  if (!isClockEnabled)
    return;
  const curd = new Date();
  const curMinute = Math.floor(curd.getTime() / 60000);
  const isFullRedraw = forceDrawAll || (curMinute !== lastDrawnMinute);
  if (isFullRedraw) { // Start of a minute or full redraw
    try {
      lastDrawnMinute = curMinute;
      updateCalEvents();
      eventTitleOffset = 0; // Reset events title scroll offset
      if (handleNextEventNotif())
        return; // Do not draw clock if a notification was drawn
      // Should update the whole clock face
      g.reset();
      g.clear();
      Bangle.drawWidgets();
      drawWeather();
      drawClock(curd);
      shouldScrollCalEvents = drawCalEvents(eventTitleOffset);
    } catch (e) {
      console.error("updateClock full redraw error:", e);
    }
  }
  if (!Bangle.isLocked() && isClockEnabled) {
    // Update seconds and scroll overflowing event titles only when unlocked
    try {
      updateSeconds(curd);
      if (!isFullRedraw && shouldScrollCalEvents) {
        drawCalEvents(eventTitleOffset);
      }
    } catch (e) {
      console.error("updateClock seconds error:", e);
    }
  }
  if (shouldScrollCalEvents)
    eventTitleOffset += 12; // For next update on next second
  scheduleNextClockUpdate();
}

/**
 * Trigger appearance/vanish of seconds immediately when unlocked/locked
 * @param {boolean} locked 
 * @param {string} reason 
 */
function onLock(locked, reason) {
  console.log("lock event: locked =", locked, "reason =", reason);
  if (isClockEnabled) {
    updateClock(locked); // Force full update only when back to locked state (otherwise, only trigger seconds update)
  }
}

// Handle touch zones on the clock face
/**
 * 
 * @param {number} _zone 
 * @param {{ x: number, y: number }} p 
 * @returns 
 */
function onTouch(_zone, p) {
  if (!isClockEnabled)
    return; // Ignore custom touch events if not showing clock face
  // Touch in events preview section -> Agenda app
  if (p.y > EVENT_FRAME_V) {
    console.log("Switching to Agenda app...");
    // Provide haptic feedback before loading
    Bangle.buzz(50).then(() => { load("agenda.app.js"); });
  }
  // Touch in weather preview section -> Weather app
  else if ((p.y < TIME_SEP_POS_V) && (p.x > LCD_CENTER_H)) { // Touch where weather preview
    console.log("Switching to weather app...");
    // Provide haptic feedback before loading
    Bangle.buzz(50).then(() => { load("weather.app.js"); });
  }
}

function cleanupClock() {
  if (!isClockEnabled)
    return;
  console.log("Clock cleanup (isClockEnabled -> false)");
  isClockEnabled = false;
  if (clockUpdateTimeout) {
    clearTimeout(clockUpdateTimeout);
    clockUpdateTimeout = undefined;
  }
  lastDrawnMinute = undefined;
  shouldScrollCalEvents = false;
  Bangle.removeListener("lock", onLock);
  Bangle.removeListener("touch", onTouch);
}

function enableClock() {
  if (isClockEnabled)
    return;
  console.log("Clock enabled");
  isClockEnabled = true;
  Bangle.setUI({
    mode: "clock",
    remove: cleanupClock
  });
  Bangle.on("lock", onLock);
  Bangle.on("touch", onTouch);

  updateClock(true); // Full clock drawing + schedule next update
}

function disableClock() {
  if (!isClockEnabled)
    return;
  console.log("Clock disabled");
  cleanupClock();
  Bangle.setUI(); // Clear clock UI settings
}


//
// Battery charging handling
//

const ICON_CHARGE_FULL = require("heatshrink").decompress(atob("nl4wcBkmSpIC/AX4C3yDGGC5wVGgQs/Fk+f/4AFCJEnCAwAJ/gXDHowAKg5TJABZfCQA4ALFjRvP+AsEh/AFRs/Fgv8CpsDFn4s/Fn4s/Fn4s/Fn4skgf/AAQgDFhs/CoQgEFk/gFin+QyIsVj4VCEwIsPgIVC/CzRFgeAFnsPZAwsOeo4sQZAgsRZAgsNv7IGFhsHFgQVFFkyeFFh5xGFiBEEFiH4LKuAFkwXDBAosMIgX+WaIsDcCQjBcCYjBN4IsVTYgsQDoosP8AVFFhybGFhsBNwwsOj6bGFh34FijmGFhyMGFktwCo4sMg4VIcBosUABIs/Fn4s/Fn4s/Fn4s/FhP/ABwsFCp4sFACIsEACIsCkAsUyQVRg4sCAX4C/ATY"));
const ICON_CHARGE_HALF = require("heatshrink").decompress(atob("nl4wcBkmSpIC/AX4C3zzFFg4XObg0CFhuQCwws/FnN//4AC+AWGBYf/5IXC8AQGABQyCbQwAMKZIsOQAJNEABRlBFgcPCx4s/Fn4s/Fn4s/Fn4s/Fn4s/Fn4s/Fn4s/FmfAgAAMn4sF/gVNgYs/Fn8cFikOFivgFilwFigOBFicfBwIsSgP/Fin/wAsTh/4Fic/O5IsKgf/JQwsO/4ABEAgsMCgX//wsQh4WDfAgsLg4VDZYgsMv4VCTwrgPZYrgOj6eGFh5uEFh5uFFh6eBcCaeBFil/TYosPDowsNgf+CowsNn6bFFks4CowsNj+AFicBcwwsOTY4sNhwVHFhkHCpCGNFigAJFn4s3/4AOFgwWPFgoARFgYARFgWeFisnLB///gUBC4QC/AX4CDA=="));
const ICON_CHARGE_LOW = require("heatshrink").decompress(atob("nl4wcBkmSpIC/AX4C3yDGGC5wVGgQs/Fk+f/4AE/IRIk4QFABX8C4Y9GABUHKZIALL4SAHABYsaN5/wFgkPCx4s/Fn4s/Fn4s/Fn4s644sU8F/Fifwn4sUgZZUwKGU4EfFifgBA4sM/wIHFkeAFinAgDIFFhv8gEHFiRuBZAwsN8EAeowsMBYIsT/EAAAgaDFhabBAAcBFhybBAAkfFhpuBAAgLEFhIgBAAi2EFhQVFcYosJNwq2FFhJuGWwrgLfASbFWZiJEcCCJENwgsOTYwsORIJuFFhv4NwwsN/hCBj4sSWwJiIFhqPIFhibFFhrIBn4sSeoJuGFhybHFhgLBCo4sMNxAsMwEHFif4gYVIFhibHFhqbIFhf8cwwsO44VJFhXgTZAsL/xuJFhZuJFhfxCpSzLFigALFn4s/Fn4s/Fn4s/FjQARFggARFgXgFimSCqMHFgQC/AX4Cb"));

const CHARGE_ICON_POS_H = 30;
const CHARGE_ICON_POS_V = 30;
const CHARGE_TEXT_H = 100;
const CHARGE_TEXT_V = 130;
const CHARGE_TEXT_ALIGN_H = -1;
const CHARGE_TEXT_ALIGN_V = -1;
const CHARGE_TEXT_ROTATION = 3;

/** @type {boolean} */
var isChargingModeActive;
/** @type {IntervalId|undefined} */
var chargeUpdatesInterval; // Handle of setInterval() while in charging mode
/** @type {boolean} */
var chargeUpdateHigh = false; // State of charge display toggle

function updateCharge() {
  let curCharge = E.getBattery();
  let curIcon;
  if (curCharge <= 20) {
    curIcon = chargeUpdateHigh ? ICON_CHARGE_HALF : ICON_CHARGE_LOW;
  } else if (curCharge <= 80) {
    curIcon = chargeUpdateHigh ? ICON_CHARGE_FULL : ICON_CHARGE_HALF;
  } else {
    curIcon = ICON_CHARGE_FULL;
  }
  g.drawImage(curIcon, CHARGE_ICON_POS_H, CHARGE_ICON_POS_V);
  g.setFont(FONT4TEXT_BIG).setFontAlign(CHARGE_TEXT_ALIGN_H, CHARGE_TEXT_ALIGN_V, CHARGE_TEXT_ROTATION).setColor(0, 0, 0);
  g.drawString(curCharge.toString() + "%", CHARGE_TEXT_H, CHARGE_TEXT_V, true /*clear background*/);
  chargeUpdateHigh = !chargeUpdateHigh;
}

function enableChargingMode() {
  if (isChargingModeActive)
    return;
  console.log("Charging mode enabled");
  Bangle.setUI();
  g.clear();
  chargeUpdatesInterval = setInterval(updateCharge, 10000);
  updateCharge();
  isChargingModeActive = true;
}

function disableChargingMode() {
  if (!isChargingModeActive)
    return;
  console.log("Charging mode disabled");
  if (chargeUpdatesInterval) {
    clearInterval(chargeUpdatesInterval);
    chargeUpdatesInterval = undefined;
  }
  isChargingModeActive = false;
}


//
// "main"
//

Bangle.loadWidgets();

// Charging event to switch to charging mode display
Bangle.on("charging", isCharging => {
  if (isCharging && !isChargingModeActive) {
    console.log("Charging detected...");
    cancelNotifPrompt();
    disableClock();
    enableChargingMode();
  } else if (!isCharging && isChargingModeActive) {
    console.log("Charging stopped.");
    disableChargingMode();
    enableClock();
  }
});

if (Bangle.isCharging()) {
  enableChargingMode();
} else {
  enableClock();
}
