import type { Page } from '@playwright/test';
import { SEL } from './selectors';

/**
 * Show the spanning-tree lesson's election (REQ-610): the lesson asks which
 * switch becomes root and which link blocks before it names either, and
 * keeps its pings disabled until then. A test about what comes after picks
 * any answer and skips the BPDU list.
 */
export async function showStpElection(page: Page) {
  await page.getByTestId(SEL.stp.predictRoot('switch-a')).click();
  await page.getByTestId(SEL.stp.predictLink('bc')).click();
  await page.getByTestId(SEL.stp.exchange).click();
  await page.getByTestId(SEL.stp.bpduSkip).click();
  await page.getByTestId(SEL.stp.electionResult).waitFor();
}
