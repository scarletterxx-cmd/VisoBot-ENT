import type { Message } from 'discord.js';
import { logger } from './logger.js';

/**
 * Schedules deletion of one or more Discord messages after {@link delayMs},
 * tracking active timers so services can clean them up on shutdown.
 */
export function scheduleMessagesDeletion(
  messages: Array<Message | null | undefined>,
  delayMs: number,
  timerRegistry?: Set<ReturnType<typeof setTimeout>>,
): ReturnType<typeof setTimeout> | null {
  const targets = messages.filter((msg): msg is Message => Boolean(msg));
  if (targets.length === 0) return null;

  const timer = setTimeout(() => {
    timerRegistry?.delete(timer);
    for (const msg of targets) {
      void msg.delete().catch((err: unknown) => {
        logger.debug(
          { err, messageId: msg.id, channelId: msg.channelId },
          'Failed to delete message',
        );
      });
    }
  }, delayMs);

  timer.unref();
  timerRegistry?.add(timer);
  return timer;
}
