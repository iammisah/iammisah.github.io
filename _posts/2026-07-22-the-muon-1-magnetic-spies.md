---
title: "The Muon 1 — Tiny Magnetic Spies"
dek: A plain-language guide to muons, how they read magnetism inside solids, and the limits that lead into simulations.
#dek: An overview to muon(s), with a focus on building up intuition for its use in materials, how and why it works and drawbacks.
#dek: Understanding μSR, the muon-site problem, and the computational methods used to find where muons stop in solids. 
category: notes
published: true
series: the-muon
series_part: 1
series_total: 5
---



Imagine a subatomic particle that lives for just two millionths of a second and weighs a ninth as much as a proton. When "**dropped**" (or **implanted**) inside a solid, it acts like a *microscopic compass needle*—and when it **decays**, it sends out (**emits**) a **flash** revealing which way it was pointing. By catching those flashes, physicists can read the hidden **magnetism** inside materials, atom by atom, in places other tools simply cannot reach.

That particle is the **[muon](https://muonsources.org/about-muons/)**, and the technique is **muon spin spectroscopy**, usually written **μSR** (spelled as **Mew-S-R**). 
In this post, I’ll break down how μSR works, what it reveals, and why computer simulations (called **first-principles calculations**) have become essential to making sense of the results. You don’t need any physics background to follow along: every technical term is explained as it appears, with a quick glossary at the end.


These notes draw on five key sources—two reviews, two software papers, and a conference talk—alongside a few of my own papers. **Note:** Any mistakes are entirely mine.


## The short version

- A muon is an unstable cousin of the electron. **[Accelerators](https://muonsources.org/muon-centres/)** can produce beams of positive muons (**μ⁺**) whose internal magnetic arrows—called **spins**—all point the same way.
- In a μSR experiment, these muons are implanted into a material. Each one stops inside the crystal, its spin **rotates** around the **local magnetic field**, and after an average of 2.2 millionths of a second it decays—emitting out a **[positron](https://en.wikipedia.org/wiki/Positron)** (a positively charged anti-electron) preferentially along the direction the spin was pointing at that instant.
- Detectors (detective police) on either side of the sample count those positrons. Repeating this millions of times builds up a signal showing how strong, how spread out, and how fast-changing the internal magnetic fields are.
- The catch is that the experiment does not tell us **where** in the crystal the muons stopped, and the muon's charge pushes its neighbouring atoms around slightly.
- First-principles simulations, which place the muon inside a quantum-mechanical model of the crystal, predict the stopping sites and the fields there so they can be checked directly against the experimental data.
- Tools such as **[MuFinder](https://gitlab.com/BenHuddart/mufinder)** and **[aiida-muon](https://github.com/positivemuon/aiida-muon/tree/main)** now automate the many calculations involved, turning site prediction into a routine companion to μSR experiments.



## Vocab

The next sections lean on a handful of words that sound more technical than they are. Here they are in everyday terms.

- **Spin and magnetic moments**. Electrons, muons and many atomic nuclei have a property called *spin*. You can picture each one as a tiny spinning ball that behaves like a very small bar magnet, with a north and a south pole. (Spin is not literal spinning, but the picture of a tiny magnet works well.) The strength and direction of such a tiny magnet is called its **magnetic moment**.

- **Magnetism**. Magnetism is what you get when many of these tiny magnets add up. In most materials they point in random directions, or cancel each other, so there is little to notice. In a magnet, like the iron in a fridge door, they line up and their effects add. Some materials are ordered in a subtler way: in an *antiferromagnet* neighbouring moments point in opposite directions, so from outside there is hardly any magnetism, yet inside the material the moments are neatly arranged. Almost all of this comes from electrons, because the tiny magnet of a nucleus is much weaker.

- **Magnetic field**. A magnet influences the space around it. That influence is its magnetic field, and it has both a strength and a direction, a bit like wind blowing across a room. A compass needle lines up with the field it sits in. A muon's spin also responds to the field, and as we will see, that response is what the experiment reads.

- **Tesla (T)**. The tesla is the unit of field strength. The Earth's field is about 50 millionths of a tesla, a fridge magnet a few thousandths (a few *millitesla*, mT), and a hospital MRI scanner 1.5 to 3 T. In the magnetic materials discussed below, the fields at the muon run from a few thousandths up to a few tenths of a tesla (see figure below).



{% include figure.html
  src="/assets/img/blog/the-muon-2026-07-22/making_sense_fields_strength.png"
  caption="<strong>Schematic illustration of how strong a tesla is.</strong>"
  class="caption-center"
  ratio="0.65"
%}


- **Internal field and local field**. An applied (or external) field is one you switch on from outside, with a magnet or a coil. A material can also make a field by itself: when its own atomic magnets are ordered, they produce an **internal magnetic field** inside the material, even with no outside magnet. The word **local** stresses that this field changes from place to place, on the scale of atoms. Think of music in a concert hall: the hall has an overall sound, but what you hear depends on where you stand. So the **local magnetic field** at a given spot, for example where a muon sits, is the total field there: the internal field from the magnets nearby, plus any applied field.

- **Quantum-mechanical**. At the scale of atoms, electrons do not behave like tiny billiard balls. They follow the rules of **quantum mechanics**: instead of a definite position, each electron is described by a wave that says where it is likely to be found, and its energy can only take certain allowed values. A **quantum-mechanical model** of a crystal is a set of equations that treats the electrons in this way. It is what lets a computer work out which arrangements of atoms are stable, how much energy they cost and what forces act on each atom.

- **First-principles simulation**. A computer calculation that starts from those basic laws and from the kinds and positions of the atoms, with little or no tuning to the experiment it is trying to explain. It is like predicting how a cake will taste from the chemistry of its ingredients, rather than copying a recipe that already worked. "*Ab initio*" is the same idea in Latin, "*from the beginning*". Real calculations still rely on approximations, and sometimes on a parameter taken from earlier benchmark work (we will meet one, called the Hubbard U).



## Meet the muon

A muon is a heavier relative of the electron. It carries the same size of electric charge but is about 207 times heavier. Most μSR experiments use the positive version, the **antimuon** (μ⁺), which behaves like a very light isotope of hydrogen: its mass is about one ninth of a proton's. Muons also form naturally when cosmic rays hit the upper atmosphere, though experiments rely on intense, controlled beams made at particle [accelerators](https://muonsources.org/muon-centres/).


A few numbers are worth keeping in mind:

- **Lifetime.** A muon lasts about 2.2 microseconds (millionths of a second i.e. 2.2 μs) on average before decaying into a positron (the antimatter partner of the electron) and two **[neutrinos](https://en.wikipedia.org/wiki/Neutrino)**. Each individual muon lives a different length of time, following the ordinary law of [radioactive decay](https://en.wikipedia.org/wiki/Radioactive_decay).
- **Spin and magnetism.** The muon has spin one half, which makes it a tiny magnet. In a magnetic field it **precesses**—wobbling like a tilted spinning top—at a rate of about 135.5 million turns per second for every tesla of field (written γ<sub>μ</sub>/2π ≈ 135.5 MHz/T). For scale, the Earth's magnetic field is around 50 millionths of a tesla and a fridge magnet is a few thousandths. A field of 0.1 T makes the muon spin turn about 13.5 million times a second. By comparison, an electron's rate is about 28025 MHz/T—roughly 207 times faster (fast as a Flash, isnt it).
- **Polarisation.** Muon beams start out essentially 100% spin-polarised, meaning all their spins point the same way. That is a gift of nature from how the muons are produced, through the decay of another particle (the **[pion](https://en.wikipedia.org/wiki/Pion)**) in a weak-force process that treats left and right differently.



## How a μSR experiment works

1. **Make the beam.** Muons are produced from the decay of pions, and they come out spin-polarised. Only a handful of facilities in the world can do this: ISIS in the United Kingdom, J-PARC and MuSIC in Japan, PSI in Switzerland and TRIUMF in Canada, with another, MELODY in China, under construction at the time of the source I used. Some beams are **pulsed** and some **continuous**, so beam time is scarce.
2. **Implant.** A muon enters the sample, loses its energy by knocking electrons about, and settles within picoseconds into a gap between the atoms, called an **interstitial site**. Which gap depends on the electrostatic landscape of the crystal. Because a positive muon is attracted to negative charge, it tends to end up near negative ions.
3. **Listen.** At rest, the muon's spin feels the magnetic field at that spot and begins to precess around it. The precession frequency is proportional to the field, ν = γ<sub>μ</sub>B/2π, so the frequency is a direct measurement of the field in the muon's neighbourhood. That local field is the sum of any applied field, the dipolar field of nearby magnetic moments and the hyperfine (contact) field from electrons at the muon's own position.
4. **Decay and detect.** When the muon decays, the positron is thrown out preferentially along the direction the spin was pointing at that moment. Detectors placed in front of and behind the sample, called forward (F) and backward (B), count positrons as a function of the time since the muon arrived.
5. **Repeat many millions of times.** Each decay is one data point. Together they build up histograms, and the normalised difference between the two detectors, the **asymmetry** `A(t) = (F − B)/(F + B)`, follows the average spin direction of all the muons over time. That curve is called the muon polarisation function, and it is what gets analysed.

<!---
You can watch this happen on the [Research page]({{ '/research/' | relative_url }}).
--->


### What the signal tells us

- **Oscillations usually mean ordered, static magnetism.** If every muon sees the same steady field, the asymmetry wiggles at a frequency set by that field. Several frequencies mean several different fields, often because muons sit at several different sites.
- **Smooth relaxation means a spread of fields.** In many materials the fields are not ordered but random and static, for example those from the tiny magnetic moments of nuclei. The signal then drops and partly recovers in a characteristic way, described by the **Gaussian Kubo–Toyabe function**. If the fields instead fluctuate in time, the signal decays exponentially, and the decay rate reports how fast the fluctuations are.
- **Three common geometries.** In *zero field* the muons probe the material's own internal fields without disturbing them. In a *longitudinal field* (along the initial spin direction) the muons are decoupled from static fields, which helps isolate the dynamics. In a *transverse field* (across it), the precession shows how the field is distributed in space, which is useful for superconductors and for measuring local susceptibility.


### Why people like it

- **A local probe.** Ordinary magnetic measurements average over the whole sample, so they cannot tell a sample that is weakly ordered everywhere from one in which a small part is strongly ordered. A muon reports on its own surroundings, so a local probe can.
- **High sensitivity.** The muon's gyromagnetic ratio is larger than that of any nucleus used in nuclear magnetic resonance (NMR), and the beam starts nearly fully polarised, where NMR works with very weak thermal polarisation.
- **Any material.** Unlike NMR or neutron scattering, it does not need particular isotopes, and it is a valuable alternative when neutron methods struggle, for example with strongly incoherent scattering or neutron absorption.
- **Wide conditions.** It works from zero field up to about 10 T and across a wide range of temperatures.
- **A useful time window.** It is sensitive to field fluctuations over a very wide range of timescales, roughly 10⁻¹⁰ to 10⁻⁵ seconds (a recent perspective quotes the range as reaching down to 10⁻¹² seconds), between what **ac susceptibility** and **neutron scattering** can see.


***Continued in [Part 2: Beyond Magnetism (and Negative Muons)]({% post_url 2026-07-22-the-muon-2-applications-and-negative-muons %}).***