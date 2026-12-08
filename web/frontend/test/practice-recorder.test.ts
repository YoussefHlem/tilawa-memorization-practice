import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => {
  const session = { id: 'session', subscribe: vi.fn(), dispose: vi.fn() };
  const stream = { getAudioTracks: () => [mocks.track] };
  return { session, track: { enabled: true }, prepared: { stream: Promise.resolve(stream), context: { suspend: vi.fn().mockResolvedValue(undefined), resume: vi.fn().mockResolvedValue(undefined) }, release: vi.fn() },
    declared: vi.fn(() => session), free: vi.fn(() => session), listen: vi.fn(), stop: vi.fn().mockResolvedValue([]), create: vi.fn() };
});
vi.mock('../src/lib/mic', () => ({ prepareMic: () => mocks.prepared }));
vi.mock('@tilawa/core/web', () => ({ createTilawa: mocks.create }));
import { PracticeRecorder } from '../src/lib/practice-recorder';
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('location', { href: 'http://localhost:5175/practice/' });
  mocks.create.mockResolvedValue({ startMemorization: mocks.declared, startFreeRecitation: mocks.free, listen: mocks.listen });
  mocks.listen.mockResolvedValue({ stop: mocks.stop }); mocks.track.enabled = true;
});
function setup() {
  const callbacks = { phase: vi.fn(), event: vi.fn(), started: vi.fn(), progress: vi.fn(), level: vi.fn(), error: vi.fn() };
  return { run: new PracticeRecorder(callbacks), callbacks };
}
it('uses declared tracking for a single surah, and continuous tracking across surahs', async () => {
  const { run } = setup(); await run.start({ from: { surah: 1, ayah: 1 }, to: { surah: 1, ayah: 7 } });
  expect(mocks.declared).toHaveBeenCalledWith({ surah: 1, fromAyah: 1, toAyah: 7 }, expect.anything());
  await run.stop(); await run.start({ from: { surah: 1, ayah: 7 }, to: { surah: 2, ayah: 2 } });
  expect(mocks.free).toHaveBeenCalledOnce(); expect(mocks.create).toHaveBeenCalledOnce(); await run.stop();
});
it('blocks double starts and pauses capture without ending the take', async () => {
  const { run } = setup(), range = { from: { surah: 1, ayah: 1 }, to: { surah: 1, ayah: 7 } };
  await Promise.all([run.start(range), run.start(range)]); expect(mocks.listen).toHaveBeenCalledOnce();
  await run.togglePause(); expect(run.phase).toBe('paused'); expect(mocks.track.enabled).toBe(false); expect(mocks.stop).not.toHaveBeenCalled();
  await run.togglePause(); expect(run.phase).toBe('listening'); expect(mocks.track.enabled).toBe(true);
  await run.stop(); expect(run.phase).toBe('ready'); expect(mocks.session.dispose).toHaveBeenCalledOnce();
});
it('releases prepared capture after a microphone failure and permits retry', async () => {
  const { run } = setup(); mocks.listen.mockRejectedValueOnce(new Error('denied'));
  await expect(run.start({ from: { surah: 1, ayah: 1 }, to: { surah: 1, ayah: 7 } })).rejects.toThrow('denied');
  expect(run.phase).toBe('ready'); expect(mocks.prepared.release).toHaveBeenCalledOnce(); expect(mocks.session.dispose).toHaveBeenCalledOnce();
});
