/**
 * Completion, streak, tag, and inspiration figures for the stats page.
 * Rates count must-do tasks only. A day with no must-do tasks is left out
 * of a rate. A day counts as active when a must-do occurrence is checked.
 */
import { type Board, type Column } from './board-model.ts';
/** Must-do totals over an inclusive date range. */
export interface RateWindow {
    /** Checked must-do occurrences. */
    done: number;
    /** Visible must-do occurrences. Zero means the window has no rate. */
    total: number;
    /** `done / total`, or null when `total` is zero. */
    rate: number | null;
}
/** Streak figures through today. */
export interface Activity {
    /** Days, through today, on which at least one task was checked. */
    activeDays: number;
    /** Current run of active days. Today is excluded until it has a completion. */
    current: number;
    /** Longest run of active days. */
    longest: number;
    /** Weekday index with the lowest must-do rate, or null when no must-do day exists. */
    weakest: number | null;
}
/** Tagged-task completion and tags with no completion in the last 7 days. */
export interface TagInsight {
    /** Completed tagged occurrences, or null when the board has no tags. */
    completed: number | null;
    /** Names of tags that had a visible task in the last 7 days and no completion. */
    stalled: string[];
}
/** Inspiration inventory. */
export interface IdeaInsight {
    /** Items on the inspiration list. */
    total: number;
    /** Items that are not archived. */
    normal: number;
    /** Archived items. */
    archived: number;
    /** Mean age in days of normal items at least a day old, or null when none are lingering. */
    dwell: number | null;
}
/** Heatmap color band. */
export type HeatBand = 'none' | 'zero' | 'low' | 'mid' | 'high' | 'future';
/** One heatmap day. */
export interface HeatCell {
    /** Calendar date. */
    date: string;
    /** Color band. */
    band: HeatBand;
    /** Checked must-do tasks. */
    done: number;
    /** Visible must-do tasks. */
    total: number;
}
/** One heatmap week, Sunday through Saturday. */
export interface HeatWeek {
    /** Seven days. */
    days: HeatCell[];
    /** Month number to print under the column, or null when the column is unlabeled. */
    month: number | null;
}
/**
 * Sum must-do completion over an inclusive range.
 * @param board - board.
 * @param start - first date.
 * @param end - last date.
 * @returns totals and the rate. The rate is null when no must-do task falls in the range.
 */
export declare function rateBetween(board: Board, start: string, end: string): RateWindow;
/**
 * Round a rate to a percentage.
 * @param rate - fraction, or null.
 * @returns a percentage from 0 to 100, or null.
 */
export declare function percentOf(rate: number | null): number | null;
/**
 * Active-day counts and the weekday with the lowest must-do rate.
 * @param board - board.
 * @param today - today's date. Days after it are ignored.
 * @returns the activity summary.
 */
export declare function activity(board: Board, today: string): Activity;
/**
 * Tagged completion, plus tags that were visible this week and not checked.
 * @param board - board.
 * @param today - today's date.
 * @returns the tag summary. `completed` is null when no tag exists.
 */
export declare function tagInsight(board: Board, today: string): TagInsight;
/**
 * Inspiration counts and the mean age of lingering items.
 * @param board - board.
 * @param now - current time in epoch milliseconds.
 * @returns the inspiration summary.
 */
export declare function ideaInsight(board: Board, now: number): IdeaInsight;
/**
 * Heatmap band for one day's must-do rate.
 * @param done - checked must-do tasks.
 * @param total - visible must-do tasks.
 * @param future - whether the date is after today.
 * @returns the band. Future days stay empty even when tasks already fall on them.
 */
export declare function heatBand(done: number, total: number, future: boolean): HeatBand;
/**
 * First date the heatmap may scroll to.
 * @param board - board.
 * @param today - today's date.
 * @returns at least 53 weeks before today, or earlier when a task starts earlier.
 */
export declare function heatOrigin(board: Board, today: string): string;
/**
 * Build the visible heatmap weeks ending at `end`.
 * @param board - board.
 * @param today - today's date. Later dates are future cells.
 * @param end - Sunday of the last visible week.
 * @param count - number of week columns.
 * @returns weeks from oldest to newest. The first column and each month change carry a month number.
 */
export declare function heatWeeks(board: Board, today: string, end: string, count: number): HeatWeek[];
/**
 * Keep a heatmap page inside the scrollable range.
 * @param candidate - Sunday of the proposed last visible week.
 * @param today - today's date.
 * @param origin - earliest date the map covers.
 * @returns the Sunday of the last visible week, never after this week or before the origin's week.
 */
export declare function clampHeatEnd(candidate: string, today: string, origin: string): string;
/**
 * Must-do completion ratio for the tasks visible on a date.
 * @param board - board.
 * @param date - date.
 * @param column - column. Only `must` feeds the ring. Optional returns null.
 * @returns a fraction, or null when that column has nothing to count.
 */
export declare function columnRate(board: Board, date: string, column: Column): number | null;
