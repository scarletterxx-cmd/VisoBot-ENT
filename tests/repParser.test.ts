import { describe, expect, it } from 'vitest';
import { parseRepReply } from '../src/utils/repParser.js';

describe('parseRepReply', () => {
  it('parses explicit +rep, rep+, and +1 triggers with optional reason', () => {
    expect(parseRepReply('+rep çok yardımcı oldun')).toEqual({
      explicit: true,
      reason: 'çok yardımcı oldun',
    });
    expect(parseRepReply('rep+')).toEqual({ explicit: true });
    expect(parseRepReply('+1')).toEqual({ explicit: true });
    expect(parseRepReply('+1 kesinlikle doğru')).toEqual({
      explicit: true,
      reason: 'kesinlikle doğru',
    });
    expect(parseRepReply('buna +1')).toEqual({ explicit: true });
  });

  it('parses Turkish and English gratitude phrases without false positives', () => {
    expect(parseRepReply('TEŞEKKÜRLER hocam')).toEqual({
      explicit: false,
      reason: 'Sohbette teşekkür edildi',
    });
    expect(parseRepReply('sağol!')).toEqual({
      explicit: false,
      reason: 'Sohbette teşekkür edildi',
    });
    expect(parseRepReply('eyw')).toEqual({
      explicit: false,
      reason: 'Sohbette teşekkür edildi',
    });

    // Must not false-match numbers or partial words
    expect(parseRepReply('+10 puan güzel')).toBeNull();
    expect(parseRepReply('2+1=3')).toBeNull();
    expect(parseRepReply('bu party çok iyiydi')).toBeNull();
    expect(parseRepReply('selam nasılsın')).toBeNull();
  });
});
