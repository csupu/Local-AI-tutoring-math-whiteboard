import { DEMO, newSession } from './data';
import { uid } from './store';

/** A ready-made example with a deliberate mistake. Needs no account, key or download. */
export const startDemo = (): Promise<string> => newSession({
  title: 'Demo: find the mistake', topic: DEMO,
  starter: ['3(x + 2) = 21', '3x + 2 = 21', '3x = 19', 'x = \\frac{19}{3}'],
  chat: [{
    id: uid(), role: 'tutor', at: Date.now(), by: 'Demo',
    text: 'This is a demo. The steps on the board were typed in for you, and one of them is wrong on purpose. MathTutor\'s checker marks them live, with no AI and no account.\n\nTry pressing **Circle my mistake**, or open the wrong line under **My steps** and change it to $3x + 6 = 21$.',
  }],
});
