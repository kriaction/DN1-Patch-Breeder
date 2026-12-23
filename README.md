# DN1 Patch Breeder

**Version 0.1.0: design preview. There is no working Digitone 1 tool yet.**

DN1 Patch Breeder will be a browser tool for making new sounds on the **Elektron Digitone 1** (DN1). You start from one sound, it creates 16 variations, you pick the ones you like and breed them into the next generation.

It is a port of [DN2 Patch Breeder](https://github.com/McTower2/DN2-Patch-Breeder) by McTower2, which does this for the Digitone II.

![Mockup of the DN1 Patch Breeder main screen](assets/dn1-mockup-breeder.png)

*Design mockup, not the finished tool.*

## Where the project stands

| Part | Status |
| --- | --- |
| Plan for translating Digitone II parameters to the DN1 | Done, a few values still to check on a DN1 |
| Screen design | Clickable mockup, still being refined |
| Choice of features to take from DN2 Patch Breeder 1.1.0 | Done |
| Update to the 1.1.0 code, with extra rules for the direction pads | Waiting in [pull request 2](https://github.com/kriaction/DN1-Patch-Breeder/pull/2) |
| DN1 version of the code | Not started |
| Starter sounds and Breed mode | Planned, recipes not written yet |
| Test on a real DN1 | Not done |

> [!WARNING]
> The code and [user guide](DOCUMENTATION.md) in this repository are still the Digitone II version. Don't use it with a DN1: the two synths use different MIDI numbers, so it would change the wrong parameters. If you have a Digitone II, use the [original tool](https://github.com/McTower2/DN2-Patch-Breeder).

## What has been done

**Parameter plan.** Every parameter the original tool controls has been compared with the Digitone OS 1.44 manual.

- The DN1's FM engine matches the Digitone II's FM Tone machine almost one to one, including its 8 algorithms.
- The filter type (off, LP12, HP12, LP24) can be changed over MIDI on the DN1, so the breeder can use it.
- The other synth machines, the third LFO, bit reduction and sample rate reduction are left out, because the DN1 doesn't have them.
- Detune takes over part of the "dirty" direction from bit and sample rate reduction.

**Direction pad rules.** The pads steer sounds between dark and bright, clean and dirty, short and long, static and evolving. New rules based on Dave Mech's Digitone cheat sheet are written for the 1.1.0 code. They pass the automated tests but haven't been heard on hardware.

**Screen design.** See below.

## How the UI looks so far

The design follows the look of Elektron's Overbridge plugin for the Digitone: flat dark panels and one colour each for synth, filter, amp and modulation. All the sounds and values in these pictures are placeholders.

The main screen, at the top of this page, has the parent sound and its 16 children, the two direction pads, the locks, and the main values of the selected sound.

### Mixing sounds

When you pick two or more sounds, **Weights / Morph** sets how much of each goes into the next parent. **Mix** averages them. **Swap** takes the synth, filter, amp and modulation sections whole, each from one sound, and the coloured dots let you choose which.

![Mockup of the Weights / Morph panel in Swap mode](assets/dn1-mockup-weights-morph.png)

### Preset Pool

A list of starting sounds and your own saved ones. You can listen to a sound, see its values and use it as the parent.

![Mockup of the Preset Pool](assets/dn1-mockup-preset-pool.png)

### Also in the design

- **Mutation, Diversity and Guidance:** how far children move from the parent, how random they are, and how strongly the pads pull.
- **Mutate by column:** each column of children gets its own kind of change, from subtle to wild.
- **Live XY:** the pads change the selected sound while you listen.
- **Locks:** keep single values or whole sections unchanged.
- **Breed mode (experimental):** keeps every generation the same type of sound, so a kick stays a kick.
- **History:** go back to an earlier generation.

## What is missing

- The DN1 parameter map and MIDI messages in the code.
- The new screens in the code. They exist only as a mockup.
- DN1 starter sounds, and the recipes that Breed mode needs.
- Three checks on a real DN1: the values for LFO destinations, the values for filter type, and how Ratio B is sent.
- Any listening test on a real DN1.

## What is next

1. Finish the screen design.
2. Write the first five sound recipes (kick, metal hit, plucked bass, bell and pad), then the rest of the 30 planned types.
3. Build the DN1 version: parameter map, breeding rules, then the new screens.
4. Check the open MIDI values and listen to the results on a real DN1.
5. Add the finished recipes to the Preset Pool and try out Breed mode. It stays only if it works well.

The order may change, because the hardware checks have to wait until a DN1 is available.

## Credits

- [DN2 Patch Breeder](https://github.com/McTower2/DN2-Patch-Breeder) by McTower2: the original tool and code, inspired by Sean Luke's Edisyn.
- [Digitone FM Bible](https://github.com/cemergin/digitone-fm-bible) by cemergin: the main reference for the planned recipes.
- Dave Mech's Digitone cheat sheet: the source of the new direction pad rules.
- [u/shhimhuntingrabbits](https://www.reddit.com/user/shhimhuntingrabbits) on Reddit: for the push to start this port.

Released under the [MIT License](LICENSE). This is an unofficial project, not affiliated with or endorsed by Elektron. Changes are listed in the [changelog](CHANGELOG.md).
