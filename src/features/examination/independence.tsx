/* Who offers what. One wording for Academies and candidates, so that no screen says more or less than another. */
import { Icon } from '@/components/icons';
import { cx } from '@/components/ui';

export const INDEPENDENCE = 'VCS is an independent platform for practice and simulation exams, and Academies provide the training and preparation. VCS is not the certification authority. A mock exam doesn’t award an official certification: official exams, results and certificates come only from the authority responsible for them.';
export const IndependenceNotice = ({ className }: { className?: string }) => <p role="note" className={cx('flex items-start gap-1.5 text-[12px] text-ink-3', className)}><Icon name="info" size={13} className="mt-0.5 shrink-0" />{INDEPENDENCE}</p>;
