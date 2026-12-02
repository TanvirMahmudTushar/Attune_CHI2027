import { describe, expect, it } from "vitest";
import { compressToEncodedURIComponent } from "lz-string";
import { decodeShare, encodeShare } from "@/lib/share";
import { dayOf, formatDay, formatDuration, formatRange, formatTime, formatUntil, zoneCity } from "@/lib/time";
import { points, prettyWhy, topicName } from "@/lib/labels";
import { readingListText } from "@/lib/reading-list";

// 2026-04-14 11:00 in Barcelona (CEST, UTC+2) = 09:00 UTC.
const T = Date.UTC(2026, 3, 14, 9, 0);
const BCN = "Europe/Brussels";

describe("time (always conference time, never device time)", () => {
  it("formats in the conference zone", () => {
    expect(formatTime(T, BCN)).toBe("11:00");
    expect(formatTime(T, "America/New_York")).toBe("05:00");
    expect(formatRange(T, T + 90 * 60_000, BCN)).toBe("11:00–12:30");
  });

  it("supports a 12-hour clock", () => {
    expect(formatTime(T + 3 * 3600_000, BCN, "12h")).toMatch(/^2:00\s?pm$/);
  });

  it("finds the calendar day in the conference zone", () => {
    const lateUtc = Date.UTC(2026, 3, 14, 23, 30); // 01:30 on the 15th in Barcelona
    expect(dayOf(lateUtc, BCN)).toBe("2026-04-15");
    expect(dayOf(lateUtc, "UTC")).toBe("2026-04-14");
  });

  it("formats calendar dates without time-zone drift", () => {
    expect(formatDay("2026-04-14")).toBe("Tue 14 Apr");
    expect(formatDay("2026-04-14", "long")).toBe("Tuesday 14 April");
  });

  it("writes durations and countdowns plainly", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(90)).toBe("1 h 30 min");
    expect(formatDuration(120)).toBe("2 h");
    expect(formatUntil(T + 12 * 60_000, T)).toBe("in 12 min");
    expect(formatUntil(T - 1, T)).toBe("now");
    expect(zoneCity("America/New_York")).toBe("New York");
  });
});

describe("share links", () => {
  it("round-trips a plan through the URL fragment", () => {
    const plan = { day: "2026-04-14", uids: ["s:224941", "e:5001"] };
    expect(decodeShare(`#p=${encodeShare(plan)}`)).toEqual(plan);
  });

  it("rejects anything that is not a well-formed plan", () => {
    expect(decodeShare("")).toBeNull();
    expect(decodeShare("#p=garbage")).toBeNull();
    expect(decodeShare(`#p=${compressToEncodedURIComponent(JSON.stringify({ v: 2, d: "2026-04-14", u: ["s:1"] }))}`)).toBeNull();
    expect(decodeShare(`#p=${compressToEncodedURIComponent(JSON.stringify({ v: 1, d: "tomorrow", u: ["s:1"] }))}`)).toBeNull();
    expect(decodeShare(`#p=${"A".repeat(5000)}`)).toBeNull();
  });

  it("drops malformed session ids and caps the size", () => {
    const raw = { v: 1, d: "2026-04-14", u: ["s:1", "<script>", 42, "x:9", ...Array.from({ length: 60 }, (_, i) => `s:${i + 2}`)] };
    const out = decodeShare(compressToEncodedURIComponent(JSON.stringify(raw)));
    expect(out?.uids[0]).toBe("s:1");
    expect(out?.uids).toHaveLength(40);
    expect(out?.uids.every((u) => /^[se]:\d+$/.test(u))).toBe(true);
  });
});

describe("labels", () => {
  it("reads topic labels as a list", () => {
    expect(topicName("VR · Virtual · Avatars")).toBe("VR, virtual, avatars");
    expect(topicName("Older adults · Digital · Health")).toBe("Older adults, digital, health");
    expect(topicName("BLV · Accessibility · DHH")).toBe("BLV, accessibility, DHH");
  });

  it("reads topic labels inside explanations as a list", () => {
    expect(prettyWhy("Matches your interest in BLV · Accessibility · Deaf (shared themes: BLV).")).toBe(
      "Matches your interest in BLV, accessibility, deaf (shared themes: BLV).",
    );
    expect(prettyWhy("Something different, from AI companions · Mental health · Chatbots.")).toBe(
      "Something different, from AI companions, mental health, chatbots.",
    );
    expect(prettyWhy("Close to what you wrote (shared themes: charts)")).toBe("Close to what you wrote (shared themes: charts)");
  });

  it("pluralises points", () => {
    expect(points(1)).toBe("1 point");
    expect(points(4.5)).toBe("4.5 points");
  });
});

describe("reading list export", () => {
  it("lists each paper with its link and note, in order", () => {
    const text = readingListText(
      [
        { id: 1, title: "First", doi: "https://doi.org/10.1145/1", savedAt: 2 },
        { id: 2, title: "Second", doi: null, savedAt: 1 },
      ],
      { "i:1": "ask about\n  methods", "s:9": "session note is not listed" },
    );
    expect(text).toContain("1. First\n   https://doi.org/10.1145/1\n   Note: ask about methods");
    expect(text).toContain("2. Second");
    expect(text).not.toContain("session note");
  });
});
