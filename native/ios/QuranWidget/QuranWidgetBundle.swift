import WidgetKit
import SwiftUI

// Shared with the app through the App Group (see WidgetBridgePlugin.swift).
private let appGroup = "group.com.cryptopanda94.quranduas"
private let brand = Color(red: 0.14, green: 0.47, blue: 0.75)          // #2378c0 (Sky)
private let deep  = Color(red: 0.06, green: 0.25, blue: 0.41)          // #0f3f68
private let cream = Color(red: 0.97, green: 0.98, blue: 1.0)           // #f7fbff
private let ink   = Color(red: 0.08, green: 0.19, blue: 0.29)          // #15314a
private let gold  = Color(red: 0.73, green: 0.51, blue: 0.15)          // #b98326
private let skyGrad = LinearGradient(colors: [brand, deep], startPoint: .topLeading, endPoint: .bottomTrailing)
private let paleGrad = LinearGradient(colors: [Color.white, Color(red: 0.91, green: 0.95, blue: 0.98)], startPoint: .top, endPoint: .bottom)

// MARK: - Data written by the app

struct WPrayer: Codable { let k: String; let n: String; let u: String; let t: Double
    var date: Date { Date(timeIntervalSince1970: t / 1000) } }
struct WAyah: Codable { let d: String; let ref: String; let ar: String; let en: String }
struct WDay: Codable { let d: String; let hd: Int; let hm: Int; let hy: Int; let w: Int; let ev: [WEv] }
/// An event is sent as [kind, title]: kind 1 = joy (green), 0 = grief (red), 2 = other (gold).
struct WEv: Codable {
    let k: Int; let t: String
    init(from decoder: Decoder) throws {
        var c = try decoder.unkeyedContainer()
        k = (try? c.decode(Int.self)) ?? 2
        t = (try? c.decode(String.self)) ?? ""
    }
    func encode(to encoder: Encoder) throws { var c = encoder.unkeyedContainer(); try c.encode(k); try c.encode(t) }
}
struct WPrayed: Codable { let d: String; let k: [String] }
struct WPayload: Codable {
    let loc: String; let prayers: [WPrayer]; let ayahs: [WAyah]; let hijri: String?
    let months: [String]?; let cal: [WDay]?; let prayed: WPrayed?
}

private func loadPayload() -> WPayload? {
    guard let s = UserDefaults(suiteName: appGroup)?.string(forKey: "widgetData"),
          let d = s.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WPayload.self, from: d)
}

private func dayKey(_ date: Date) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

private let timeFmt: DateFormatter = { let f = DateFormatter(); f.timeStyle = .short; f.dateStyle = .none; return f }()

extension View {
    /// iOS 17+ requires every widget (lock screen ones too) to declare its background.
    @ViewBuilder func widgetBackground<B: ShapeStyle>(_ color: B, accessory: Bool = false) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            self.containerBackground(for: .widget) { if accessory { Color.clear } else { Rectangle().fill(color) } }
        } else if accessory {
            self
        } else {
            self.padding().background(color)
        }
    }
}

private func isAccessory(_ f: WidgetFamily) -> Bool {
    if #available(iOSApplicationExtension 16.0, *) {
        return f == .accessoryInline || f == .accessoryRectangular || f == .accessoryCircular
    }
    return false
}

// MARK: - Next prayer widget

struct PrayerEntry: TimelineEntry {
    let date: Date
    let next: WPrayer?
    let loc: String
    let hijri: String
    var list: [WPrayer] = []
}

struct PrayerProvider: TimelineProvider {
    func placeholder(in context: Context) -> PrayerEntry {
        PrayerEntry(date: Date(),
                    next: WPrayer(k: "asr", n: "Asr", u: "عصر", t: Date().addingTimeInterval(83 * 60).timeIntervalSince1970 * 1000),
                    loc: "Your city", hijri: "")
    }
    func getSnapshot(in context: Context, completion: @escaping (PrayerEntry) -> Void) {
        completion(entries(from: Date()).first ?? placeholder(in: context))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<PrayerEntry>) -> Void) {
        let es = entries(from: Date())
        if es.isEmpty {
            let e = PrayerEntry(date: Date(), next: nil, loc: "", hijri: "")
            completion(Timeline(entries: [e], policy: .after(Date().addingTimeInterval(3600))))
        } else {
            completion(Timeline(entries: es, policy: .atEnd))
        }
    }
    /// One entry now, then a new one at every upcoming prayer time so the widget moves on by itself.
    private func entries(from now: Date) -> [PrayerEntry] {
        guard let p = loadPayload() else { return [] }
        let ps = p.prayers.sorted { $0.t < $1.t }
        let times = [now] + ps.map { $0.date }.filter { $0 > now }
        return times.prefix(15).map { d in
            PrayerEntry(date: d, next: ps.first { $0.date > d.addingTimeInterval(1) },
                        loc: p.loc, hijri: p.hijri ?? "",
                        list: Array(ps.filter { $0.date > d.addingTimeInterval(1) }.prefix(5)))
        }
    }
}

struct PrayerWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: PrayerEntry

    var body: some View {
        content.widgetBackground(skyGrad, accessory: isAccessory(family))
    }

    private func row(_ p: WPrayer, big: Bool) -> some View {
        let isNext = p.t == entry.next?.t
        return HStack {
            Text(p.n).font(.system(size: big ? 19 : 15, weight: isNext ? .bold : .medium))
            Spacer(minLength: 4)
            Text(timeFmt.string(from: p.date)).font(.system(size: big ? 19 : 15, weight: isNext ? .bold : .medium)).monospacedDigit()
        }
        .foregroundColor(isNext ? deep : .white)
        .padding(.horizontal, 10).padding(.vertical, big ? 7 : 4)
        .background(RoundedRectangle(cornerRadius: 9).fill(isNext ? Color.white : Color.white.opacity(0.12)))
    }

    private func nextBlock(_ n: WPrayer, nameSize: CGFloat, timeSize: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("NEXT PRAYER").font(.system(size: 11, weight: .bold)).foregroundColor(.white.opacity(0.8))
            Text(n.n).font(.system(size: nameSize, weight: .bold)).foregroundColor(.white).minimumScaleFactor(0.7).lineLimit(1)
            Text(timeFmt.string(from: n.date)).font(.system(size: timeSize, weight: .semibold)).foregroundColor(.white).monospacedDigit()
            HStack(spacing: 3) { Text("in"); Text(n.date, style: .relative) }
                .font(.system(size: 13)).foregroundColor(.white.opacity(0.9)).lineLimit(1)
        }
    }

    @ViewBuilder var content: some View {
        if let n = entry.next {
            switch family {
            case .accessoryInline:
                Text("\(n.n) \(timeFmt.string(from: n.date))")
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(n.n)  \(timeFmt.string(from: n.date))").font(.system(size: 17, weight: .bold))
                    Text(n.date, style: .relative).font(.system(size: 14))
                    Text(entry.loc).font(.system(size: 11)).opacity(0.75).lineLimit(1)
                }
            case .systemMedium:
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 0) {
                        nextBlock(n, nameSize: 30, timeSize: 22)
                        Spacer(minLength: 0)
                        Text(entry.loc).font(.system(size: 11)).foregroundColor(.white.opacity(0.75)).lineLimit(1)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    VStack(spacing: 3) { ForEach(entry.list, id: \.t) { row($0, big: false) } }
                        .frame(maxWidth: .infinity)
                }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(entry.loc).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                        Spacer()
                        Text(entry.hijri).font(.system(size: 13)).lineLimit(1)
                    }.foregroundColor(.white.opacity(0.85))
                    nextBlock(n, nameSize: 40, timeSize: 26)
                    VStack(spacing: 6) { ForEach(entry.list, id: \.t) { row($0, big: true) } }
                    Spacer(minLength: 0)
                }
            default:
                VStack(alignment: .leading, spacing: 0) {
                    nextBlock(n, nameSize: 30, timeSize: 22)
                    Spacer(minLength: 0)
                    Text(n.u).font(.system(size: 18)).foregroundColor(.white.opacity(0.85))
                    Text(entry.loc).font(.system(size: 11)).foregroundColor(.white.opacity(0.75)).lineLimit(1)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        } else {
            Text(isAccessory(family) ? "Open Quran & Duas" : "Open Quran & Duas and choose your city")
                .font(.system(size: 15, weight: .medium)).foregroundColor(isAccessory(family) ? .primary : .white).multilineTextAlignment(.center)
        }
    }
}

struct PrayerWidget: Widget {
    let kind = "PrayerWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PrayerProvider()) { entry in
            PrayerWidgetView(entry: entry)
        }
        .configurationDisplayName("Next Prayer")
        .description("Your next prayer time and a countdown (Shia Ithna Ashari times).")
        .supportedFamilies(prayerFamilies)
    }
    private var prayerFamilies: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) {
            return [.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline]
        }
        return [.systemSmall, .systemMedium, .systemLarge]
    }
}

// MARK: - Ayah of the day widget

struct AyahEntry: TimelineEntry {
    let date: Date
    let ayah: WAyah?
}

struct AyahProvider: TimelineProvider {
    func placeholder(in context: Context) -> AyahEntry {
        AyahEntry(date: Date(), ayah: WAyah(d: "", ref: "Ash-Sharh 94:5–6",
                                            ar: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا",
                                            en: "For indeed, with hardship [will be] ease."))
    }
    func getSnapshot(in context: Context, completion: @escaping (AyahEntry) -> Void) {
        completion(entry(for: Date()) ?? placeholder(in: context))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<AyahEntry>) -> Void) {
        let cal = Calendar.current
        var es: [AyahEntry] = []
        for i in 0..<8 {
            let day = i == 0 ? Date() : cal.startOfDay(for: cal.date(byAdding: .day, value: i, to: Date())!)
            if let e = entry(for: day) { es.append(e) }
        }
        if es.isEmpty { es = [placeholder(in: context)] }
        completion(Timeline(entries: es, policy: .atEnd))
    }
    private func entry(for date: Date) -> AyahEntry? {
        guard let p = loadPayload() else { return nil }
        let key = dayKey(date)
        return AyahEntry(date: date, ayah: p.ayahs.first { $0.d == key } ?? p.ayahs.last)
    }
}

struct AyahWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: AyahEntry

    var body: some View {
        content.widgetBackground(paleGrad, accessory: isAccessory(family))
    }

    /// Arabic over English at one pair of sizes. `fit` makes the texts report their full height,
    /// so ViewThatFits can tell whether this pair fits the widget.
    private func ayahTexts(_ a: WAyah, _ ar: CGFloat, _ en: CGFloat, fit: Bool) -> some View {
        VStack(alignment: .center, spacing: 12) {
            Text(a.ar).font(.system(size: ar, weight: .medium))
                .multilineTextAlignment(.center)
                .environment(\.layoutDirection, .rightToLeft)
                .foregroundColor(ink)
                .frame(maxWidth: .infinity)
                .fixedSize(horizontal: false, vertical: fit)
            Text(a.en).font(.system(size: en))
                .multilineTextAlignment(.center)
                .foregroundColor(ink.opacity(0.85))
                .frame(maxWidth: .infinity)
                .fixedSize(horizontal: false, vertical: fit)
        }
    }

    /// Large size: the whole verse, at the biggest text size that still fits.
    private func largeAyah(_ a: WAyah) -> some View {
        VStack(alignment: .center, spacing: 8) {
            Text("AYAH OF THE DAY · \(a.ref.uppercased())").font(.system(size: 11, weight: .bold)).foregroundColor(gold).lineLimit(1)
            ViewThatFits(in: .vertical) {
                ayahTexts(a, 34, 18, fit: true)
                ayahTexts(a, 29, 16.5, fit: true)
                ayahTexts(a, 25, 15, fit: true)
                ayahTexts(a, 21.5, 13.5, fit: true)
                ayahTexts(a, 18.5, 12.5, fit: true)
                ayahTexts(a, 16, 11.5, fit: true)
                ayahTexts(a, 14, 10.5, fit: false).minimumScaleFactor(0.6)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .layoutPriority(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder var content: some View {
        if let a = entry.ayah {
            switch family {
            case .systemLarge:
                largeAyah(a)
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text(a.ref).font(.system(size: 12, weight: .semibold)).opacity(0.8)
                    Text(a.en).font(.system(size: 14)).lineLimit(3)
                }
            default:
                let large = false
                VStack(alignment: .center, spacing: large ? 12 : 6) {
                    Text("AYAH OF THE DAY · \(a.ref.uppercased())").font(.system(size: 11, weight: .bold)).foregroundColor(gold).lineLimit(1)
                    Text(a.ar).font(.system(size: large ? 34 : 26, weight: .medium))
                        .multilineTextAlignment(.center)
                        .environment(\.layoutDirection, .rightToLeft)
                        .lineLimit(large ? 6 : 2).minimumScaleFactor(0.6)
                        .foregroundColor(ink)
                    Text(a.en).font(.system(size: large ? 18 : 15))
                        .multilineTextAlignment(.center)
                        .lineLimit(large ? 8 : 3).minimumScaleFactor(0.75)
                        .foregroundColor(ink.opacity(0.85))
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
        } else {
            Text("Open Quran & Duas once to load today's ayah")
                .font(.system(size: 15)).multilineTextAlignment(.center)
        }
    }
}

struct AyahWidget: Widget {
    let kind = "AyahWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AyahProvider()) { entry in
            AyahWidgetView(entry: entry)
        }
        .configurationDisplayName("Ayah of the Day")
        .description("A verse of the Quran every day, in Arabic and English. The large size shows the whole verse.")
        .supportedFamilies(ayahFamilies)
    }
    private var ayahFamilies: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) {
            return [.systemMedium, .systemLarge, .accessoryRectangular]
        }
        return [.systemMedium, .systemLarge]
    }
}

// MARK: - Night style shared by the date, calendar, prayers and verse widgets

private let nightGrad = LinearGradient(colors: [Color(red: 0.086, green: 0.149, blue: 0.231), Color(red: 0.051, green: 0.094, blue: 0.157)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing)
private let verseGrad = RadialGradient(colors: [Color(red: 0.25, green: 0.47, blue: 0.71), Color(red: 0.11, green: 0.28, blue: 0.46), Color(red: 0.06, green: 0.15, blue: 0.25)],
                                       center: UnitPoint(x: 0.3, y: 0.2), startRadius: 4, endRadius: 330)
private let goldN  = Color(red: 0.89, green: 0.71, blue: 0.33)          // #e3b453
private let mutedN = Color(red: 0.62, green: 0.69, blue: 0.77)          // #9fb0c4
private let softN  = Color(red: 0.87, green: 0.91, blue: 0.94)          // #dfe7f0
private let trackN = Color(red: 0.15, green: 0.22, blue: 0.31)          // #26384f
private let joyC   = Color(red: 0.24, green: 0.81, blue: 0.49)
private let griefC = Color(red: 0.94, green: 0.38, blue: 0.35)

private func evColor(_ k: Int) -> Color { k == 1 ? joyC : (k == 0 ? griefC : goldN) }

/// Small app mark in the corner, like the app icon.
private struct AppMark: View {
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 5).fill(brand)
            Image(systemName: "moon.fill").font(.system(size: 9, weight: .bold)).foregroundColor(.white)
        }.frame(width: 18, height: 18)
    }
}

private func weekdayName(_ d: Date) -> String {
    let f = DateFormatter(); f.dateFormat = "EEEE"; return f.string(from: d).uppercased()
}
private func shortDate(_ d: Date) -> String {
    let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("d MMM"); return f.string(from: d)
}

struct DayEntry: TimelineEntry {
    let date: Date
    let day: WDay?
    let monthName: String
    let month: [WDay]          // every day of this Hijri month that the app sent
    let next: (days: Int, ev: WEv)?
}

private func makeDayEntry(_ p: WPayload?, at date: Date) -> DayEntry {
    guard let p = p, let cal = p.cal, let today = cal.first(where: { $0.d == dayKey(date) }) else {
        return DayEntry(date: date, day: nil, monthName: "", month: [], next: nil)
    }
    let months = p.months ?? []
    let name = today.hm >= 1 && today.hm <= months.count ? months[today.hm - 1] : ""
    let month = cal.filter { $0.hm == today.hm && $0.hy == today.hy }
    var next: (Int, WEv)? = nil
    if let i = cal.firstIndex(where: { $0.d == today.d }) {
        for j in i..<cal.count { if let e = cal[j].ev.first { next = (j - i, e); break } }
    }
    return DayEntry(date: date, day: today, monthName: name, month: month, next: next.map { (days: $0.0, ev: $0.1) })
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry {
        DayEntry(date: Date(), day: WDay(d: "", hd: 24, hm: 6, hy: 1448, w: 5, ev: []), monthName: "Jumada al-Thani", month: [], next: nil)
    }
    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        let e = makeDayEntry(loadPayload(), at: Date()); completion(e.day == nil ? placeholder(in: context) : e)
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let p = loadPayload(), cal = Calendar.current
        var es = [makeDayEntry(p, at: Date())]
        for i in 1..<8 { es.append(makeDayEntry(p, at: cal.startOfDay(for: cal.date(byAdding: .day, value: i, to: Date())!))) }
        completion(Timeline(entries: es, policy: .atEnd))
    }
}

private struct EventLine: View {
    let next: (days: Int, ev: WEv)?
    var body: some View {
        if let n = next {
            let lbl = n.days == 0 ? "TODAY" : (n.days == 1 ? "TOMORROW" : "IN \(n.days) DAYS")
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Circle().fill(evColor(n.ev.k)).frame(width: 6, height: 6).alignmentGuide(.firstTextBaseline) { d in d[.bottom] - 1 }
                (Text(lbl + "  ").font(.system(size: 9.5, weight: .bold)).foregroundColor(goldN)
                 + Text(n.ev.t).font(.system(size: 10.5, weight: .medium)).foregroundColor(softN))
                    .lineLimit(2)
            }
        }
    }
}

private struct DateBlock: View {
    let e: DayEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(weekdayName(e.date)).font(.system(size: 10.5, weight: .bold)).kerning(0.9).foregroundColor(goldN)
            Text("\(e.day?.hd ?? 0)").font(.system(size: 38, weight: .semibold)).foregroundColor(.white).padding(.top, 2)
            Text(e.monthName).font(.system(size: 13.5, weight: .semibold)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.8)
            Text("\(e.day?.hy ?? 0) AH · \(shortDate(e.date))").font(.system(size: 11, weight: .medium)).foregroundColor(mutedN).lineLimit(1)
            Spacer(minLength: 6)
            EventLine(next: e.next)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct IslamicDateView: View {
    @Environment(\.widgetFamily) var family
    let entry: DayEntry
    var body: some View {
        Group {
            if entry.day == nil {
                Text("Open Quran & Duas once to load the Islamic calendar").font(.system(size: 13, weight: .medium)).foregroundColor(.white).multilineTextAlignment(.center)
            } else if family == .accessoryInline {
                Text("\(entry.day!.hd) \(entry.monthName) \(entry.day!.hy)")
            } else if family == .accessoryRectangular {
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(entry.day!.hd) \(entry.monthName)").font(.system(size: 16, weight: .bold)).lineLimit(1)
                    Text("\(entry.day!.hy) AH").font(.system(size: 13))
                    if let n = entry.next { Text((n.days == 0 ? "Today: " : "In \(n.days)d: ") + n.ev.t).font(.system(size: 11)).lineLimit(1).opacity(0.8) }
                }
            } else {
                ZStack(alignment: .topTrailing) { DateBlock(e: entry); AppMark() }
            }
        }
        .widgetBackground(nightGrad, accessory: isAccessory(family))
    }
}

struct IslamicDateWidget: Widget {
    let kind = "IslamicDateWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: DayProvider()) { IslamicDateView(entry: $0) }
            .configurationDisplayName("Islamic Date")
            .description("Today's Hijri date and the next event from the Shia calendar.")
            .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryInline])
    }
}

struct IslamicCalendarView: View {
    let entry: DayEntry
    private let cols = Array(repeating: GridItem(.flexible(), spacing: 0), count: 7)
    var body: some View {
        Group {
            if entry.day == nil {
                Text("Open Quran & Duas once to load the Islamic calendar").font(.system(size: 13, weight: .medium)).foregroundColor(.white)
            } else {
                HStack(alignment: .top, spacing: 12) {
                    DateBlock(e: entry).frame(width: 132)
                    VStack(spacing: 4) {
                        HStack {
                            Text("\(entry.monthName.uppercased()) \(entry.day!.hy)").font(.system(size: 9.5, weight: .bold)).kerning(0.8)
                                .foregroundColor(mutedN).lineLimit(1).minimumScaleFactor(0.7)
                            Spacer(minLength: 2)
                            AppMark()
                        }
                        LazyVGrid(columns: cols, spacing: 1) {
                            ForEach(Array(["M", "T", "W", "T", "F", "S", "S"].enumerated()), id: \.offset) { _, d in
                                Text(d).font(.system(size: 9.5, weight: .semibold)).foregroundColor(Color(red: 0.5, green: 0.56, blue: 0.65)).frame(height: 15)
                            }
                            ForEach(cells.indices, id: \.self) { i in cell(cells[i]) }
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
        }
        .widgetBackground(nightGrad)
    }
    /// Blank cells before the 1st (weeks start on Monday), then the days of the month.
    private var cells: [WDay?] {
        guard let first = entry.month.first else { return [] }
        let lead = (first.w + 6) % 7
        return Array(repeating: nil, count: lead) + entry.month.map { Optional($0) }
    }
    @ViewBuilder private func cell(_ d: WDay?) -> some View {
        if let d = d {
            let isToday = d.d == entry.day?.d
            ZStack(alignment: .bottom) {
                Text("\(d.hd)").font(.system(size: 10.5, weight: isToday ? .bold : .medium))
                    .foregroundColor(isToday ? Color(red: 0.06, green: 0.1, blue: 0.16) : softN)
                    .frame(width: 18, height: 18)
                    .background(Circle().fill(isToday ? goldN : Color.clear))
                if let e = d.ev.first, !isToday { Circle().fill(evColor(d.ev.contains { $0.k == 0 } ? 0 : e.k)).frame(width: 4, height: 4).offset(y: 2) }
            }.frame(height: 18)
        } else {
            Color.clear.frame(height: 18)
        }
    }
}

struct IslamicCalendarWidget: Widget {
    let kind = "IslamicCalendarWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: DayProvider()) { IslamicCalendarView(entry: $0) }
            .configurationDisplayName("Islamic Calendar")
            .description("Today's Hijri date with the whole month. Green dots are births and Eids, red dots are martyrdoms.")
            .supportedFamilies([.systemMedium])
    }
}

// MARK: - Prayers today (ring)

struct PrayedEntry: TimelineEntry {
    let date: Date
    let done: Int
    let next: WPrayer?
    let hasData: Bool
}

struct PrayedProvider: TimelineProvider {
    func placeholder(in context: Context) -> PrayedEntry {
        PrayedEntry(date: Date(), done: 3, next: WPrayer(k: "maghrib", n: "Maghrib", u: "مغرب", t: Date().addingTimeInterval(5400).timeIntervalSince1970 * 1000), hasData: true)
    }
    func getSnapshot(in context: Context, completion: @escaping (PrayedEntry) -> Void) {
        completion(loadPayload() == nil ? placeholder(in: context) : entry(loadPayload(), Date()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<PrayedEntry>) -> Void) {
        let p = loadPayload(), now = Date(), cal = Calendar.current
        var times = [now]
        if let p = p { times += p.prayers.map { $0.date }.filter { $0 > now }.prefix(10) }
        times.append(cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: now)!))
        times = Array(Set(times)).sorted()
        completion(Timeline(entries: times.map { entry(p, $0) }, policy: .atEnd))
    }
    private func entry(_ p: WPayload?, _ d: Date) -> PrayedEntry {
        guard let p = p else { return PrayedEntry(date: d, done: 0, next: nil, hasData: false) }
        let done = (p.prayed?.d == dayKey(d)) ? min(5, p.prayed?.k.count ?? 0) : 0
        let next = p.prayers.sorted { $0.t < $1.t }.first { $0.date > d.addingTimeInterval(1) }
        return PrayedEntry(date: d, done: done, next: next, hasData: true)
    }
}

struct PrayedView: View {
    let entry: PrayedEntry
    var body: some View {
        ZStack(alignment: .topTrailing) {
            VStack(alignment: .leading, spacing: 0) {
                Text("PRAYERS TODAY").font(.system(size: 10.5, weight: .bold)).kerning(0.9).foregroundColor(goldN)
                HStack(spacing: 10) {
                    ZStack {
                        Circle().stroke(trackN, lineWidth: 7)
                        Circle().trim(from: 0, to: CGFloat(entry.done) / 5)
                            .stroke(goldN, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                    }.frame(width: 58, height: 58)
                    VStack(alignment: .leading, spacing: 0) {
                        Text("\(entry.done)/5").font(.system(size: 22, weight: .bold)).foregroundColor(.white)
                        Text("prayed").font(.system(size: 11, weight: .medium)).foregroundColor(mutedN)
                    }
                }.padding(.top, 9)
                Spacer(minLength: 4)
                if let n = entry.next {
                    (Text("\(n.n) at ").foregroundColor(softN) + Text(timeFmt.string(from: n.date)).foregroundColor(.white).fontWeight(.semibold))
                        .font(.system(size: 11.5, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8)
                }
                Text(entry.done >= 5 ? "All done. Alhamdulillah" : (entry.done == 0 ? "Tap to mark your prayers" : "\(5 - entry.done) to go. Keep it up."))
                    .font(.system(size: 10.5, weight: .medium)).foregroundColor(mutedN).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 1)
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            AppMark()
        }
        .widgetBackground(nightGrad)
    }
}

struct PrayedWidget: Widget {
    let kind = "PrayedWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PrayedProvider()) { PrayedView(entry: $0) }
            .configurationDisplayName("Prayers Today")
            .description("How many of today's five prayers you have marked as prayed, and the next prayer.")
            .supportedFamilies([.systemSmall])
    }
}

// MARK: - Verse of the day, night style

struct VerseNightView: View {
    let entry: AyahEntry
    var body: some View {
        ZStack(alignment: .topTrailing) {
            if let a = entry.ayah {
                VStack(spacing: 7) {
                    Text(a.ar).font(.system(size: 22, weight: .medium)).foregroundColor(.white)
                        .multilineTextAlignment(.center).environment(\.layoutDirection, .rightToLeft)
                        .lineLimit(2).minimumScaleFactor(0.55)
                    Text("“\(a.en)”").font(.system(size: 12.5, weight: .medium)).foregroundColor(Color(red: 0.89, green: 0.93, blue: 0.97))
                        .multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.7)
                    Text("\(a.ref.uppercased()) · VERSE OF THE DAY").font(.system(size: 9, weight: .bold)).kerning(0.9).foregroundColor(goldN).lineLimit(1).minimumScaleFactor(0.7)
                }.frame(maxWidth: .infinity, maxHeight: .infinity).padding(.horizontal, 6)
            } else {
                Text("Open Quran & Duas once to load today's verse").font(.system(size: 13)).foregroundColor(.white)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            AppMark()
        }
        .widgetBackground(verseGrad)
    }
}

struct VerseNightWidget: Widget {
    let kind = "VerseNightWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AyahProvider()) { VerseNightView(entry: $0) }
            .configurationDisplayName("Verse of the Day · Night")
            .description("Today's verse in Arabic and English, in a dark blue style.")
            .supportedFamilies([.systemMedium])
    }
}

// MARK: - Bundle

@main
struct QuranWidgetBundle: WidgetBundle {
    var body: some Widget {
        PrayerWidget()
        AyahWidget()
        IslamicDateWidget()
        IslamicCalendarWidget()
        PrayedWidget()
        VerseNightWidget()
    }
}
