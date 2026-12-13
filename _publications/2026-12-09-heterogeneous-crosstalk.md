---
title: "Heterogeneous Crosstalk-Aware Static Timing Analysis Based on the Composite Current Source Model"
collection: publications
category: manuscripts
permalink: /publication/2026-12-09-heterogeneous-crosstalk
excerpt: ''
date: 2026-12-09
venue: 'IEEE Access (Early Access)'
journal: 'IEEE Access'
venue_short: "IEEE Access"
venue_url: 'https://ieeexplore.ieee.org/xpl/RecentIssue.jsp?punumber=6287639'
authors: 'Zhuangfei Wang, Haichuan Liu, Zizheng Guo, Zuodong Zhang, Guannan Guo, Runsheng Wang and Yibo Lin'
doi: '10.1109/ACCESS.2026.3758258'
pages: '190642-190654'
paperurl: 'https://ieeexplore.ieee.org/document/11816082'
---

At advanced technology nodes, higher interconnect resistance and coupling capacitance increasingly constrain circuit performance and make accurate timing analysis more challenging. The traditional nonlinear delay model (NLDM) is unable to adequately capture nonlinear signal propagation under strong coupling and Miller effects, whereas accurately evaluating the composite current source (CCS) model through transient simulation incurs substantial computational cost in static timing analysis (STA). To address this challenge, we propose, to the best of our knowledge, the first GPU-accelerated framework for crosstalk-aware STA, with CCS-based transient simulation serving as its modeling basis. For base timing, the framework employs an efficient two-phase transient-simulation flow to capture nonlinear signal propagation. For crosstalk analysis in signal integrity (SI) mode, it jointly simulates CCS drivers and coupled interconnect networks to compute crosstalk-induced delays. Experiments on six post-route sequential-logic benchmarks based on commercial 14-nm and 7-nm technologies demonstrate average speedups of $5.07\times$ for base timing analysis and $6.07\times$ for crosstalk analysis over PrimeTime. HSPICE-referenced timing evaluations confirm that the accelerated analyses maintain timing accuracy.
