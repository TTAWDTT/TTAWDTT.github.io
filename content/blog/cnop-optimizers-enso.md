---
date: 2026-09-07
category: 气象学
tags: 气象学, CNOP, ENSO, 优化器
source: CNOP
---

# 不同优化器用于求 ENSO 事件的 CNOP 的表现

此文建立在前一篇《Adam的失效》的基础上，对 ENSO 这一场景的 CNOP，使用不同的优化器求解，并观察其表现，随后从数学角度进行解释。

需要注意的是，此文的结论只适用于 ENSO 事件，原因在于该事件是一个强线性事件（在前文中有说明）——这意味着起初将 CNOP （条件非线性最优扰动）应用在 ENSO 事件的求解，甚至以其作为开端——是一个非常不好的选择。

实验结果如下，Adam 最弱，剩下三个从优化效果来看差不多，但从优化步数来看，SGD+momentum 最优，plain SGD 次之，SPG2-style 再次。

![不同优化器求解 ENSO 事件 CNOP 表现对比图](/blog-images/cnop/enso-optimizers.webp)

## SGD+momentum

Adam 和 plain SGD 在之前提过，这里不再介绍。SGD+momentum 的意思是，为原来的 SGD 带上动量——其实就是一个速度变量：
$$v_t=\mu v_{t-1}+\nabla_\delta J(\delta_t)$$
然后用其累计速度更新：
$$\delta_{t+1} = \delta_t + \eta v_t $$
其中$\mu$ 是momentum系数，一般取0.9。

直观来说，SGD+momentum保留了之前的运动方向，假如持续在朝一个方向运动，那么优化就会越来越快；假如剃度方向来回变换，相反方向的速度就会互相抵消，以减小震荡。

由于这是一个强线性问题，所以优化器接收到的梯度信号始终朝着同一方向——这导致SGD+momentum持续加速——导致其以极快的速度完成了优化。

## SPG2-style

SPG2 其实是一类优化思想，即“根据局部曲率自动调步长的投影梯度法”，其精髓在于利用前后两步的“参数变化”和“梯度变化”来估计一个合适的步长。在这次实验中，使用的是 safeguarded Barzilai-Borwein spectral projected-gradient ——带保护机制的 Barzilai-Borwein 谱投影梯度法。

其精髓在于步长可调，而宏观结构与一般结构一致，即：
$$\tilde{\delta}_{t+1} = \delta_t + \alpha_tg_t$$
随后进行约束投影：
$$\delta_{t+1} = Proj_c(\tilde{\delta}_{t+1})$$
其中 $c$ 是约束集合，$\alpha$ 是步长，在 Barzilai-Borwein 中采用如下方式调节步长：

定义相邻两步的参数变化：
$$s_{t-1} = \delta_t - \delta_{t-1}$$
定义相邻两步的梯度变化：
$$y_{t-1} = g_t - g_{t-1}$$
新的步长为：
$$\alpha_t = \frac{s_{t-1}^Ts_{t-1}}{s_{t-1}^Ty_{t-1}}$$
另外由于步长也会变化了，故自然引入了对步长数值的保护机制:
```python
alpha = clip(alpha, 1e-4, 0.5)
```

关于这个公式从何而来，首先，从泰勒展开，$y \approx Hs$ ，其中 H 是指 Hessian 矩阵。随后在 Barzilai-Borwein 的做法中，用一个标量 $\lambda$ 近似 $H$ ，即 $H \approx \lambda I$ ，因此有 $y \approx \lambda s$ 。

为了找到最合适的 $\lambda$ ，须最小化：
$$\min_{\lambda}\left| y-\lambda s \right|^2$$
求解得到：
$$\lambda = \frac{s^Ty}{s^Ts}$$
而梯度步长是曲率的倒数，所以取 $\alpha = \frac{s^Ts}{s^Ty}$ 。

观察其分母 $s^Ty$ 可以发现，其衡量的是参数变化的方向与梯度变化方向的一致程度——越大则说明越陡峭——所以步长会相应地变小。

这也是 SPG2-style 收敛速度偏慢的原因——不够激进。

而 SPG2-style 本身只改变了步长，在优化方向上，仍与 SGD 一致，故也可以到达相同的终点。
