import { TestBed } from '@angular/core/testing';
import { MAX_SECONDS, Recorder } from './recorder';

class FakeMediaRecorder {
  static last: FakeMediaRecorder;
  static data = 'sound';
  readonly mimeType = 'audio/webm';
  state = 'inactive';
  ondataavailable?: (e: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: () => void;
  constructor(readonly stream: MediaStream) {
    FakeMediaRecorder.last = this;
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob([FakeMediaRecorder.data]) });
    this.onstop?.();
  }
}

describe('Recorder', () => {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn();
  const createObjectURL = vi.fn();
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.clearAllMocks();
    FakeMediaRecorder.data = 'sound';
    getUserMedia.mockReset().mockResolvedValue(stream);
    let n = 0;
    createObjectURL.mockReset().mockImplementation(() => `blob:${++n}`);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    TestBed.configureTestingModule({ providers: [Recorder] });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('records, counts the seconds, and turns the microphone off at the end', async () => {
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    expect(recorder.state()).toBe('recording');
    vi.advanceTimersByTime(3000);
    expect(recorder.seconds()).toBe(3);

    recorder.stop();

    expect(recorder.state()).toBe('idle');
    expect(recorder.url()).toBe('blob:1');
    expect(track.stop).toHaveBeenCalled();
  });

  it('stops by itself after the longest answer', async () => {
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    vi.advanceTimersByTime(MAX_SECONDS * 1000);
    expect(recorder.state()).toBe('idle');
    expect(recorder.url()).toBe('blob:1');
  });

  it('replaces the last recording and frees it', async () => {
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    recorder.stop();
    await recorder.start();
    expect(recorder.url()).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:1');
    recorder.stop();
    expect(recorder.url()).toBe('blob:2');
  });

  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'failed'],
  ])('says why it could not record: %s', async (name, problem) => {
    getUserMedia.mockRejectedValue(new DOMException('no', name));
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    expect(recorder.state()).toBe('idle');
    expect(recorder.problem()).toBe(problem);
  });

  it('says so when nothing was recorded', async () => {
    FakeMediaRecorder.data = '';
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    recorder.stop();
    expect(recorder.url()).toBeNull();
    expect(recorder.problem()).toBe('failed');
  });

  it('turns the microphone off when the learner left before allowing it', async () => {
    let allow: (s: MediaStream) => void = () => undefined;
    getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
    const recorder = TestBed.inject(Recorder);
    const started = recorder.start();
    recorder.reset();
    allow(stream);
    await started;
    expect(recorder.state()).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
  });

  it('throws a running recording away on reset', async () => {
    const recorder = TestBed.inject(Recorder);
    await recorder.start();
    recorder.reset();
    expect(track.stop).toHaveBeenCalled();
    expect(recorder.url()).toBeNull();
    expect(recorder.state()).toBe('idle');
    expect(recorder.seconds()).toBe(0);
  });

  it('is not supported without a microphone API', () => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    expect(TestBed.inject(Recorder).supported).toBe(false);
  });
});
