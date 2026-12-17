/**
 * useSmartPolling.test.tsx (#620, updated for #999)
 *
 * Tests for the ref-based implementation that fixes #878.
 * The second (hasInitialized-latch) implementation was removed in #999;
 * tests specific to its backoff/refetch features are no longer applicable.
 */

import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { useSmartPolling } from "./useSmartPolling";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useSmartPolling (ref-based, #878 fix)", () => {
  it("fetches on mount and sets data", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ n: 1 });
    const { result } = renderHook(() =>
      useSmartPolling({ fetchFn, intervalMs: 1000 }),
    );

    await act(async () => { await Promise.resolve(); });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ n: 1 });
    expect(result.current.isLoading).toBe(false);
  });

  it("polls on the interval", async () => {
    let call = 0;
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(++call));
    renderHook(() => useSmartPolling({ fetchFn, intervalMs: 1000 }));

    await act(async () => { await Promise.resolve(); });
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("does not poll when enabled is false", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ n: 1 });
    renderHook(() => useSmartPolling({ fetchFn, intervalMs: 1000, enabled: false }));

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("re-enables and restarts polling when enabled flips back to true", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ n: 1 });
    const { rerender } = renderHook(
      ({ enabled }) => useSmartPolling({ fetchFn, intervalMs: 1000, enabled }),
      { initialProps: { enabled: true } },
    );

    await act(async () => { await Promise.resolve(); });
    const countAfterMount = fetchFn.mock.calls.length;

    rerender({ enabled: false });
    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });
    expect(fetchFn.mock.calls.length).toBe(countAfterMount);

    rerender({ enabled: true });
    await act(async () => { await Promise.resolve(); });
    expect(fetchFn.mock.calls.length).toBeGreaterThan(countAfterMount);
  });

  it("calls onDataChange when data changes", async () => {
    let call = 0;
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(++call));
    const onDataChange = vi.fn();
    renderHook(() =>
      useSmartPolling({ fetchFn, intervalMs: 1000, onDataChange }),
    );

    await act(async () => { await Promise.resolve(); });
    expect(onDataChange).toHaveBeenCalledWith(1);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(onDataChange).toHaveBeenCalledWith(2);
  });

  it("sets error state when fetch throws", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("fetch failed"));
    const { result } = renderHook(() =>
      useSmartPolling({ fetchFn, intervalMs: 1000 }),
    );

    await act(async () => { await Promise.resolve(); });

    expect(result.current.error?.message).toBe("fetch failed");
    expect(result.current.isLoading).toBe(false);
  });

  it("cleans up interval on unmount", async () => {
    const fetchFn = vi.fn().mockResolvedValue("x");
    const { unmount } = renderHook(() =>
      useSmartPolling({ fetchFn, intervalMs: 1000 }),
    );

    await act(async () => { await Promise.resolve(); });
    const countAfterMount = fetchFn.mock.calls.length;
    unmount();

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });
    expect(fetchFn.mock.calls.length).toBe(countAfterMount);
  });
});
