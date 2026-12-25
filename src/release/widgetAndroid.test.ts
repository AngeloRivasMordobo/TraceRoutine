/**
 * The home-screen widget on Android (TR-91): the app's own module, modules/widget/android. It draws the sheet the app
 * writes (modules/widget/README.md) with Android's own widget classes and nothing else, so the build gains no
 * permission, no service and no library. What its files must agree on with the app, and with each other, is compared
 * here; what it draws was looked at on an emulator, and what it works out is tested in Kotlin beside it
 * (android/src/test, `./gradlew :widget:testDebugUnitTest`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import appJson from '../../app.json';
import en from '../i18n/en.json';
import es from '../i18n/es.json';
import type { Activity } from '../engine';

vi.mock('react-native', () => ({ Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default } }));
const { dark } = await import('../ui/tokens');
const { STATE_CODES, WIDGET_ROWS, marked, widgetSheet } = await import('../widget/model');
const { resolveSystemPath } = await import('../navigation/links');

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const module = 'modules/widget/android';
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const main = (file: string) => read(`${module}/src/main/${file}`);
const sources = readdirSync(join(root, module, 'src/main/java/app/traceroutine/widget')).sort();
/** A Kotlin file without its comments: what is quoted there is not code. (A link's two slashes start none.) */
const kotlin = (file: string) => main(`java/app/traceroutine/widget/${file}`).replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, '');
const code = sources.map(kotlin).join('\n');
/** An XML file without its comments. */
const xml = (file: string) => main(file).replace(/<!--[\s\S]*?-->/g, '');
const manifest = xml('AndroidManifest.xml');
/** The module's tests of what it works out (Sheet.kt), which Gradle runs. */
const tests = read(`${module}/src/test/java/app/traceroutine/widget/SheetTest.kt`);
/** The strings of a values folder, as Android reads them. */
const strings = (folder: string) => Object.fromEntries([...xml(`res/${folder}/widget_strings.xml`).matchAll(/<string name="(\w+)">([^<]*)<\/string>/g)].map(([, name, text]) => [name, text!.replace(/\\'/g, "'")]));
/** The attributes of the one `appwidget-provider` in a file. */
const provider = (file: string) => Object.fromEntries([...xml(`res/xml/${file}`).matchAll(/android:(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

describe("the widget's module on Android (TR-91)", () => {
  it('is linked under the name the JavaScript asks for, with everything it calls', async () => {
    type Prebuild = { exp: { _internal?: { autolinkedModules?: string[] } } };
    const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<Prebuild> };
    const { exp } = await getPrebuildConfigAsync(root, { platforms: ['android'], packageName: appJson.expo.android.package });
    expect(exp._internal?.autolinkedModules).toContain('widget');
    const config = JSON.parse(read('modules/widget/expo-module.config.json')) as { platforms: string[]; android: unknown };
    expect(config.platforms).toContain('android');
    expect(config.android).toEqual({ modules: ['app.traceroutine.widget.WidgetModule'] });
    const native = kotlin('WidgetModule.kt');
    expect(native).toContain('Name("TraceWidget")');
    expect(native).toContain('Events("onMark")');
    const js = read('src/widget/native.ts');
    expect(js).toContain("requireOptionalNativeModule<WidgetNative>('TraceWidget')");
    // Every call of the interface, and no other: `addListener` is Expo's own, for the event.
    const asked = [...js.slice(js.indexOf('export interface WidgetNative')).matchAll(/^  (\w+)\??\(/gm)].map((m) => m[1]!).filter((name) => name !== 'addListener');
    expect([...native.matchAll(/Function\("(\w+)"\)/g)].map((m) => m[1]).sort()).toEqual(asked.sort());
    expect(asked).toEqual(expect.arrayContaining(['write', 'marks', 'drop', 'clear', 'canPin', 'pin']));
  }, 60_000);

  it('adds no permission, service or library: two widgets and the clock, none of them open to another app', () => {
    expect(manifest).not.toMatch(/<uses-permission|<service|<provider|<activity|BOOT_COMPLETED|android:permission=/);
    const receivers = [...manifest.matchAll(/<receiver\b([^>]*)>/g)].map((m) => m[1]!);
    expect(receivers.map((r) => r.match(/android:name="\.(\w+)"/)?.[1])).toEqual(['WeekWidget', 'MonthWidget', 'ClockReceiver']);
    for (const receiver of receivers) expect(receiver).toContain('android:exported="false"');
    // What Android tells them: a widget to draw, and the clock or the time zone set, which need no permission.
    expect([...manifest.matchAll(/<action android:name="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'android.appwidget.action.APPWIDGET_UPDATE',
      'android.appwidget.action.APPWIDGET_UPDATE',
      'android.intent.action.TIME_SET',
      'android.intent.action.TIMEZONE_CHANGED',
    ]);
    // No Glance, Compose or WorkManager, which would bring their own services and permissions: only what Android and
    // Expo's module core already give, and JUnit for the tests on the computer.
    const gradle = read(`${module}/build.gradle`).replace(/\/\/.*$/gm, '');
    expect([...gradle.matchAll(/^\s*(\w+)\s+['"]([^'"]+)['"]\s*$/gm)].filter(([, kind]) => /mplementation|^api$|^kapt$|^ksp$/.test(kind!)).map(([, kind, what]) => `${kind} ${what}`)).toEqual(['testImplementation junit:junit:4.13.2']);
    const imports = [...new Set([...code.matchAll(/^import ([\w.]+)/gm)].map((m) => m[1]!.split('.').slice(0, 2).join('.')))].sort();
    expect(imports).toEqual(['android.app', 'android.appwidget', 'android.content', 'android.graphics', 'android.net', 'android.os', 'android.util', 'android.view', 'android.widget', 'expo.modules', 'java.io', 'java.util', 'kotlin.math', 'org.json']);
  });

  it('works out the day and the marks in a file with no Android in it, which is tested on the computer', () => {
    expect(sources).toEqual(['Pictures.kt', 'Receivers.kt', 'Sheet.kt', 'WidgetModule.kt', 'WidgetStore.kt', 'Widgets.kt']);
    expect([...kotlin('Sheet.kt').matchAll(/^import ([\w.]+)/gm)].map((m) => m[1])).toEqual(['java.util.Calendar', 'java.util.Locale']);
    for (const name of ['pick(', 'marked(', 'argb(', 'faded(', 'dayKey(', 'afterMidnight(']) {
      expect(kotlin('Sheet.kt'), name).toContain(`internal fun ${name}`);
      expect(tests, name).toContain(name);
    }
    expect(kotlin('Sheet.kt')).toContain('internal class Marks {');
    expect(tests).toContain('Marks()');
  });
});

/**
 * The Kotlin `marked()` is tested where Gradle runs, which is not here. So its tests' answers are tied to the app's own
 * `marked()` (src/widget/model.ts): the same days are built here, the app's function is run on them, and SheetTest.kt
 * has to expect exactly what it gives. A change to the rule in TypeScript fails here until the Kotlin test says the
 * same, and that test then fails until the Kotlin does it.
 */
describe("the marks on a day, as the Android widget's own tests expect them (TR-91)", () => {
  const dates = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
  /** SheetTest.kt's `day`: each activity missed up to the day before, to do that day, to come after it. */
  const day = (at: number, ids: string[], moving: string[]) => {
    const weekToday = (4 + at) % 7;
    const week = 'x'.repeat(weekToday) + 'p' + 'f'.repeat(6 - weekToday);
    const month = 'x'.repeat(17 + at) + 'p' + 'f'.repeat(13 - at);
    const rows = ids.map((id) => ({ id, name: `${id}!`, hue: 'sky', week, month, mark: `${id}!: mark as done`, moves: moving.includes(id) }));
    return { date: dates[at]!, month: 'December', weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], weekToday, monthToday: 17 + at, due: ids, left: ['Done for today', '1 due today', '2 due today', '3 due today'], rows };
  };
  const still = { days: dates.map((_, at) => day(at, ['read', 'gym'], [])) };
  const moving = { days: dates.map((_, at) => day(at, ['read', 'walk', 'gym'], ['walk', 'gym'])) };
  const on = (id: string, at: number) => ({ activityId: id, date: dates[at]! });
  const row = (shown: { rows: { id: string; week: string; month: string }[] }, id: string) => shown.rows.find((r) => r.id === id)!;
  const kotlinList = (ids: string[]) => `listOf(${ids.map((id) => `"${id}"`).join(', ')})`;

  it('builds the same days as the Kotlin tests do', () => {
    expect(tests).toContain(`private val dates = listOf(${dates.map((d) => `"${d}"`).join(', ')})`);
    expect(tests).toContain('val weekToday = (4 + at) % 7');
    expect(tests).toContain('val week = "x".repeat(weekToday) + "p" + "f".repeat(6 - weekToday)');
    expect(tests).toContain('val month = "x".repeat(17 + at) + "p" + "f".repeat(13 - at)');
    expect(tests).toContain('private val moving = dates.indices.map { day(it, listOf("read", "walk", "gym"), setOf("walk", "gym")) }');
  });

  it('a marked day is done from that day on, and no longer due on its own', () => {
    const friday = marked(still, 0, [on('read', 0)]);
    expect(tests).toContain(`assertEquals("${row(friday, 'read').week}", day.rows[0].week)`);
    expect(tests).toContain(`assertEquals(${kotlinList(friday.due)}, day.due)`);
    expect(tests).toContain(`assertEquals("${row(marked(still, 1, [on('read', 0)]), 'read').week}", next.rows[0].week)`);
    expect(tests).toContain(`assertEquals("${row(marked(still, 3, [on('read', 0)]), 'read').week}", monday.rows[0].week)`);
    expect([friday.waits, marked(still, 3, [on('read', 0)]).waits]).toEqual([false, false]);
  });

  it('a row whose days move waits for the app from the day after its mark, and the others keep their taps', () => {
    const walked = [on('walk', 0)];
    const friday = marked(moving, 0, walked);
    expect(tests).toContain(`assertEquals("${row(friday, 'walk').week}", day.row("walk").week)`);
    expect(friday.waits).toBe(false);
    const next = marked(moving, 1, walked);
    expect(row(next, 'walk').week).toBe('xxxxd--'); // as the README's example
    expect(tests).toContain(`assertEquals("${row(next, 'walk').week}", next.row("walk").week)`);
    expect(row(next, 'walk').month).toBe(`${'x'.repeat(17)}d${'-'.repeat(13)}`);
    expect(tests).toContain('assertEquals("x".repeat(17) + "d" + "-".repeat(13), next.row("walk").month)');
    expect(tests).toContain(`assertEquals(${kotlinList(next.due)}, next.due)`);
    expect(next.waits).toBe(true);
    expect(row(next, 'read')).toEqual(row(moving.days[1]!, 'read'));
    const monday = marked(moving, 3, walked);
    expect(tests).toContain(`assertEquals("${row(monday, 'walk').week}", monday.row("walk").week)`);
    expect(row(monday, 'walk').month.slice(17)).toBe(`d${'-'.repeat(13)}`);
    // Two marks, in either order.
    const two = [on('walk', 0), on('walk', 1)];
    const sunday = marked(moving, 2, two);
    expect(marked(moving, 2, [...two].reverse())).toEqual(sunday);
    expect(tests).toContain(`assertEquals("${row(sunday, 'walk').week}", sunday.day.row("walk").week)`);
    expect(tests).toContain(`assertEquals(${kotlinList(sunday.due)}, sunday.day.due)`);
    // A number of times a week.
    const gym = marked(moving, 1, [on('gym', 0)]);
    expect(tests).toContain(`assertEquals("${row(gym, 'gym').week}", next.row("gym").week)`);
    expect(tests).toContain(`assertEquals(${kotlinList(gym.due)}, next.due)`);
    // A row that follows the calendar, marked three days running.
    const calendar = marked(moving, 3, [0, 1, 2].map((at) => on('read', at)));
    expect(tests).toContain(`assertEquals("${row(calendar, 'read').month.slice(17, 21)}", day.row("read").month.substring(17, 21))`);
    expect(calendar.waits).toBe(false);
    // What the Kotlin says of each: who waits, and who does not.
    expect(tests.match(/assertTrue\((?:\w+\.)?waits\)/g)).toHaveLength(3);
    expect(tests.match(/assertFalse\(waits\)/g)).toHaveLength(3);
  });

  it('draws what waits: no tap on a row that is not due, and the words to open the app where it says how many are left', () => {
    const widgets = kotlin('Widgets.kt');
    expect(widgets).toContain('val (day, waits) = marked(sheet.days, picked.index, marks)');
    expect(widgets).toContain('fun left(day: Day) = if (stale || waits) sheet.stale else day.left.getOrElse(day.due.size) { "" }');
    expect(widgets).toContain('words(views, R.id.widget_left, shown.left(day), 11f, strength) { it.muted }');
    // The week has no line for it: a screen reader is told the same words, and not its seven letters.
    expect(widgets).toContain('if (shown.sheet.open) views.setContentDescription(R.id.widget_days, shown.left(day))');
    expect(xml('res/layout/widget_week.xml')).toMatch(/android:importantForAccessibility="noHideDescendants"\s+android:orientation="horizontal">\s*<TextView\s+android:id="@\+id\/widget_letter_0"/);
    // A sheet that has run out stops every tap; a row that waits stops only its own, by leaving `due`.
    expect(widgets).toContain('val marks = sheet.open && !stale\n');
    expect(kotlin('WidgetStore.kt')).toContain('row.optBoolean("moves")');
  });
});

describe('the widget where the home screen lists it, on Android (TR-91)', () => {
  it("names its two sizes in the app's own words, in both languages", () => {
    expect(strings('values')).toEqual({ widget_week_name: en.widget.weekName, widget_week_about: en.widget.weekAbout, widget_month_name: en.widget.monthName, widget_month_about: en.widget.monthAbout });
    expect(strings('values-es')).toEqual({ widget_week_name: es.widget.weekName, widget_week_about: es.widget.weekAbout, widget_month_name: es.widget.monthName, widget_month_about: es.widget.monthAbout });
    // An apostrophe is written \' in Android's files, or the build stops.
    for (const folder of ['values', 'values-es']) expect(xml(`res/${folder}/widget_strings.xml`)).not.toMatch(/[^\\]'/);
    for (const [size, info] of [['Week', 'widget_week_info'], ['Month', 'widget_month_info']] as const) {
      const key = size.toLowerCase();
      expect(manifest).toMatch(new RegExp(`android:name="\\.${size}Widget"\\s+android:exported="false"\\s+android:label="@string/widget_${key}_name"`));
      expect(manifest).toMatch(new RegExp(`${size}Widget"[\\s\\S]*?android:name="android\\.appwidget\\.provider"\\s+android:resource="@xml/${info}"`));
      expect(provider(`${info}.xml`).description).toBe(`@string/widget_${key}_about`);
    }
    // Nothing else is written in the module: every word on the widget itself comes from the sheet, in the app's language.
    expect(readdirSync(join(root, module, 'src/main/res')).sort()).toEqual(['drawable', 'layout', 'values', 'values-es', 'values-v31', 'xml']);
    for (const layout of readdirSync(join(root, module, 'src/main/res/layout'))) expect(xml(`res/layout/${layout}`), layout).not.toMatch(/android:(?:text|contentDescription|hint)=/);
    expect(code.match(/"[^"\n]*[A-Za-z]{3,} [A-Za-z]{3,}[^"\n]*"/g) ?? []).toEqual([]);
  });

  it('is a small size of two cells by two and a medium one of four by two, on the home screen only, never drawn on a timer', () => {
    const week = provider('widget_week_info.xml');
    const month = provider('widget_month_info.xml');
    expect(week).toMatchObject({ targetCellWidth: '2', targetCellHeight: '2', minWidth: '110dp', minHeight: '110dp', initialLayout: '@layout/widget_week' });
    expect(month).toMatchObject({ targetCellWidth: '4', targetCellHeight: '2', minWidth: '250dp', minHeight: '110dp', initialLayout: '@layout/widget_month' });
    for (const info of [week, month]) expect(info).toMatchObject({ widgetCategory: 'home_screen', updatePeriodMillis: '0', resizeMode: 'horizontal|vertical' });
  });

  it("has the dark theme's ground before the app has left a sheet, and Android's own corners for a widget", () => {
    expect(xml('res/values/widget_values.xml')).toContain(`<color name="widget_ground">${dark.bg}</color>`);
    expect(xml('res/drawable/widget_ground.xml')).toContain('android:color="@color/widget_ground"');
    expect(xml('res/drawable/widget_ground.xml')).toContain('android:radius="@dimen/widget_radius"');
    expect(xml('res/values-v31/widget_values.xml')).toContain('<dimen name="widget_radius">@android:dimen/system_app_widget_background_radius</dimen>');
    // The home screen rounds the view of that name itself: the whole widget, which is each layout's first view.
    for (const layout of ['widget_week.xml', 'widget_month.xml']) expect(xml(`res/layout/${layout}`).replace(/<\?xml[^>]*\?>/, '')).toMatch(/^\s*<FrameLayout[^>]*android:id="@android:id\/background"/);
    // No colour of the tokens is written in the module but that one: the sheet carries the rest.
    const colours = sources.map(kotlin).concat(readdirSync(join(root, module, 'src/main/res'), { recursive: true }).filter((f) => String(f).endsWith('.xml')).map((f) => xml(`res/${String(f)}`))).join('\n').match(/#[0-9a-fA-F]{6,8}\b/g);
    expect(colours).toEqual([dark.bg]);
  });
});

describe('what the Android widget does (TR-91)', () => {
  const activity = (id: string, color: string): Activity => ({ id, name: id, icon: 'star', color, record: 'check', start: '2026-11-01', freq: { type: 'daily' } });
  const sheets = (['filled', 'outlined', 'dots'] as const).map((cellStyle) => widgetSheet({ activities: [activity('a', 'sky')], today: '2026-12-18', lang: 'en', themeMode: 'auto', access: 'open', cellStyle, accentMode: 'activity' }, () => null));

  it('reads every field of the sheet the app writes, and none it does not write', () => {
    const store = kotlin('WidgetStore.kt');
    const readIn = (from: string, to: string) => [...new Set([...store.slice(store.indexOf(from), to ? store.indexOf(to) : undefined).matchAll(/(?:get|opt|colour)\w*\("(\w+)"/g)].map((m) => m[1]!))].sort();
    const [sheet] = sheets;
    const looks = sheets.flatMap((s) => Object.values(s.themes).flatMap((th) => Object.values(th.hues).flatMap((hue) => Object.values(hue))));
    // The words on the widget come written, so it has no use for the language.
    expect(readIn('private fun readSheet', 'private fun JSONArray.objects')).toEqual([...Object.keys(sheet!).filter((key) => key !== 'lang'), ...Object.keys(sheet!.themes), ...Object.keys(sheet!.texts)].sort());
    expect(readIn('private fun theme(', 'private fun look(')).toEqual(Object.keys(sheet!.themes.dark).sort());
    expect(readIn('private fun look(', 'private fun day(')).toEqual([...new Set(looks.flatMap((look) => Object.keys(look)))].sort());
    expect(readIn('private fun day(', '')).toEqual([...new Set([...Object.keys(sheet!.days[0]!), ...Object.keys(sheet!.days[0]!.rows[0]!)])].sort());
    expect(readIn('private fun readMarks', 'private fun readSheet')).toEqual(['activityId', 'date']);
    expect(store).toContain('JSONObject().put("activityId", it.activityId).put("date", it.date)');
    // A sheet the phone refuses is the app's to write again: `write` says so, and keeps the old one meanwhile.
    expect(store).toMatch(/fun write\(context: Context, json: String\) \{\s*load\(context\)\s*save\(file\(context, SHEET\), json\)\s*sheet = readSheet\(json\)\s*\}/);
    expect(store).toMatch(/catch \(e: IOException\) \{\s*out\?\.let\(file::failWrite\)\s*throw e\s*\}/);
    // The state letters it knows by name are the app's.
    const letters = [...kotlin('Pictures.kt').matchAll(/'(.)'/g)].map((m) => m[1]!);
    expect([...new Set(letters)].sort()).toEqual(['-', 'a', 'd', 'm', 'p', 's']);
    for (const letter of letters) expect(Object.values(STATE_CODES)).toContain(letter);
    expect(kotlin('Widgets.kt')).toContain(`private const val ROWS = ${WIDGET_ROWS}\n`);
  });

  it("keeps the sheet and the marks in the app's own storage, out of the phone's backups, and never opens the database", () => {
    const store = kotlin('WidgetStore.kt');
    expect(store).toContain('File(context.noBackupFilesDir, "widget")');
    expect(code.match(/\b(?:filesDir|cacheDir|getExternal\w+|externalCacheDir|getSharedPreferences|openFileOutput)\b/g) ?? []).toEqual([]);
    expect(code).not.toMatch(/sqlite/i);
    // One lock for every reader and writer: the widget's taps, its redraws and the app's JavaScript share a process.
    const calls = [...store.slice(store.indexOf('internal object WidgetStore'), store.indexOf('private fun readMarks')).matchAll(/^  (@Synchronized\n  )?fun (\w+)\(/gm)];
    expect(calls.map((m) => m[2])).toEqual(['now', 'write', 'mark', 'marks', 'drop', 'clear']);
    for (const call of calls) expect(call[1], call[2]).toBeTruthy();
  });

  it('forgets, on a drop, only marks the app was last given: one made since waits for the next time', () => {
    const store = kotlin('WidgetStore.kt');
    // The app is given the marks through `give`, which remembers them, and `drop` counts in those.
    expect(store).toMatch(/fun marks\(context: Context\): String \{\s*load\(context\)\s*return json\(marks\.give\(\)\)\s*\}/);
    expect(store).toMatch(/fun drop\(context: Context, count: Int\) \{\s*load\(context\)\s*marks\.drop\(count\)\s*saveMarks\(context\)\s*\}/);
    const sheet = kotlin('Sheet.kt');
    expect(sheet).toMatch(/fun give\(\): List<Mark> = all\(\)\.also \{ given = it \}/);
    expect(sheet).toMatch(/fun drop\(count: Int\) \{\s*val logged = given\.take\(count\.coerceAtLeast\(0\)\)\s*waiting\.removeAll\(logged\)\s*given = given\.drop\(logged\.size\)\s*\}/);
    expect(tests).toContain('fun dropForgetsTheMarksTheAppWasLastGiven_andNeverOneMadeSince()');
    // The app writes its new sheet, then drops: each has the widgets drawn again, in that order, on one thread.
    const native = kotlin('WidgetModule.kt');
    for (const call of ['write(context, sheet)', 'drop(context, count)', 'clear(context)']) expect(native).toMatch(new RegExp(`WidgetStore\\.${call.replace(/[()]/g, '\\$&')}\\s*Widgets\\.redrawSoon\\(context\\)`));
    expect(kotlin('Widgets.kt')).toContain('private val worker = Executors.newSingleThreadExecutor()');
  });

  it("draws today's ring at the cell's own frame, and the cell inside it", () => {
    const pictures = kotlin('Pictures.kt');
    expect(pictures).toContain('val inset = if (i == today) ring + max(1f, (0.5f * d).roundToInt().toFloat()) else 0f');
    expect(pictures).toContain('cell(canvas, look, x + inset, y + inset, side - 2 * inset, look.round)');
    expect(pictures).toContain('val box = RectF(x + ring / 2, y + ring / 2, x + side - ring / 2, y + side - ring / 2)');
    // 1.5 points in the week, 1 in the month.
    const widgets = kotlin('Widgets.kt');
    expect(widgets).toMatch(/Row::week, day\.weekToday, side, gap, rowGap, margin, whole\(1\.5f\), strength\)/);
    expect(widgets).toMatch(/Row::month, day\.monthToday, side, gap, 0, 0, whole\(1f\), strength\)/);
  });

  it('marks a day only from its own check: a tap of this app alone, which waits for the app to log it', () => {
    const widgets = kotlin('Widgets.kt');
    // Every tap is handed to the home screen closed: it can send it, never change it.
    const taps = widgets.match(/PendingIntent\.get\w+\([^\n]*/g) ?? [];
    expect(taps).toHaveLength(3); // the alarm, Today, a check
    for (const tap of taps) expect(tap).toContain('PendingIntent.FLAG_IMMUTABLE');
    // The check's tap names this app's own receiver, and only while the day drawn is today's, due, with Pro.
    expect(widgets).toContain('val marks = sheet.open && !stale');
    expect(widgets).toMatch(/if \(shown\.marks && row\.id in day\.due\) \{\s*val mark = Intent\(context, MonthWidget::class\.java\)\.setAction\(MARK\)\.setData\(markUri\(day\.date, row\.id\)\)/);
    expect(sources.filter((file) => kotlin(file).includes('WidgetStore.mark('))).toEqual(['Receivers.kt']);
    expect(kotlin('Receivers.kt')).toMatch(/WidgetStore\.mark\(context, mark\)\s*Widgets\.redraw\(context\)\s*WidgetStore\.onMark\?\.invoke\(\)/);
  });

  it('opens Today from a tap anywhere else, or Settings, where Pro is, while the sheet says Pro is what is missing', () => {
    const widgets = kotlin('Widgets.kt');
    // With no sheet at all, and with Pro or where the app may not talk about it: Today.
    expect(widgets).toContain(`val link = if (shown?.sheet?.access == "locked") "${appJson.expo.scheme}://settings" else "${appJson.expo.scheme}://today"`);
    expect(widgets).toContain('val open = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName)');
    expect(widgets).toMatch(/setOnClickPendingIntent\(android\.R\.id\.background, PendingIntent\.getActivity\(context, 0, open, /);
    expect([...code.matchAll(/traceroutine:\/\/(\w+)/g)].map((m) => m[1]).sort()).toEqual(['settings', 'today']);
    // The app's own links: Today's is rewritten to its route, and Settings' is left as it came, for the tab of that name.
    expect(resolveSystemPath('traceroutine://today')).toBe('/');
    expect(resolveSystemPath('traceroutine://settings')).toBe('traceroutine://settings');
    expect(existsSync(join(root, 'app/(tabs)/settings.tsx'))).toBe(true);
    // The sheet's own word for it is kept as written.
    expect(kotlin('WidgetStore.kt')).toContain('access = sheet.optString("access")');
    expect(kotlin('Sheet.kt')).toContain('val open get() = access == "open"');
  });

  it('follows the day with one alarm that needs no permission and does not wake the phone, and has none with no widget', () => {
    const widgets = kotlin('Widgets.kt');
    expect(widgets).toContain('if (any) alarms.setWindow(AlarmManager.RTC, afterMidnight(GregorianCalendar()), ALARM_WINDOW, newDay) else alarms.cancel(newDay)');
    expect(code.match(/RTC_WAKEUP|ELAPSED_REALTIME|setExact|setAlarmClock|AllowWhileIdle|setRepeating|setInexactRepeating|WorkManager|JobScheduler/g) ?? []).toEqual([]);
    expect(code.match(/alarms\.set\w*\(/g)).toEqual(['alarms.setWindow(']);
    // Each of Android's calls for a widget, the alarm and a clock that is set draw them all again, which sets the alarm.
    const receivers = kotlin('Receivers.kt');
    for (const call of ['onUpdate', 'onAppWidgetOptionsChanged', 'onDisabled', 'onReceive']) expect(receivers).toMatch(new RegExp(`override fun ${call}\\([^)]*\\) = Widgets\\.redraw\\(context\\)`));
  });
});
