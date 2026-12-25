# Expected values for tests/stats.test.ts, from the SingleCaseES package (GPL-3).
# The package is only run here; none of its code is copied or shipped.
#   Rscript reference/generate.R > reference/expected.json
suppressMessages(library(SingleCaseES))
set.seed(20261225)

num <- function(x) if (is.null(x) || length(x) == 0 || !is.finite(x)) "null" else format(x, digits = 15, scientific = FALSE, trim = TRUE)
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")

# Newcombe (2006) method 5 interval, solved independently as a quartic. The package's own
# root finder is only good to about 3e-5, and collapses to [1, 1] or [0, 0] when NAP is 1 or 0.
polymul <- function(a, b) { r <- rep(0, length(a) + length(b) - 1); for (i in seq_along(a)) for (j in seq_along(b)) r[i + j - 1] <- r[i + j - 1] + a[i] * b[j]; r }
newcombe <- function(N, m, n) {
  h <- (m + n) / 2 - 1; z2 <- qnorm(0.975)^2
  d <- polymul(c(2, -1), c(1, 1))                      # (2 - t)(1 + t)
  bracket <- d + h * c(1, 0, -1) + h * c(0, 2, -1)      # each term times d
  eq <- polymul(c(N^2, -2 * N, 1), d) - z2 / (m * n) * polymul(c(0, 1, -1), bracket)
  r <- polyroot(eq); r <- Re(r[abs(Im(r)) < 1e-7]); r <- sort(r[r > -1e-9 & r < 1 + 1e-9])
  c(min(r), max(r))
}

one <- function(A, B, dir, name) {
  est <- function(f, ...) tryCatch(suppressWarnings(suppressMessages(f(A_data = A, B_data = B, improvement = dir, ...))), error = function(e) NULL)
  full <- function(r) vec(c(r$Est, r$SE, r$CI_lower, r$CI_upper))
  plain <- function(r) num(if (is.data.frame(r)) r$Est else r)
  s <- function(k, v) paste0("\"", k, "\":", v)
  paste0("{", paste(c(
    s("name", paste0("\"", name, "\"")), s("dir", paste0("\"", dir, "\"")), s("A", vec(A)), s("B", vec(B)),
    s("nap", full(est(NAP))), s("napCI", vec(newcombe(est(NAP)$Est, length(A), length(B)))), s("tau", full(est(Tau))),
    s("tauBC", full(est(Tau_BC, warn = FALSE))),
    s("tauU", plain(est(Tau_U))), s("pnd", plain(est(PND))), s("pem", plain(est(PEM))),
    s("ird", plain(est(IRD))), s("smd", full(est(SMD)))
  ), collapse = ","), "}")
}

pub <- list(
  list("Parker & Vannest 2009", c(4, 3, 4, 3, 4, 7, 5, 2, 3, 2), c(5, 9, 7, 9, 7, 5, 9, 11, 11, 10, 9)),
  list("package manual example", c(20, 20, 26, 25, 22, 23), c(28, 25, 24, 27, 30, 30, 29))
)
out <- character()
for (p in pub) for (d in c("increase", "decrease")) out <- c(out, one(p[[2]], p[[3]], d, p[[1]]))
for (k in 1:240) {
  m <- sample(3:20, 1); n <- sample(3:20, 1)
  effect <- sample(c(-15, -5, 0, 5, 15, 40), 1); slope <- sample(c(0, 0, 0.5, -1), 1)
  y <- 50 + slope * seq_len(m + n) + c(rep(0, m), rep(effect, n)) + rnorm(m + n, 0, 6)
  # A third whole numbers (many ties), a third one decimal, a third coarse steps of 5.
  y <- switch(k %% 3 + 1, round(y), round(y, 1), 5 * round(y / 5))
  out <- c(out, one(y[1:m], y[m + 1:n], sample(c("increase", "decrease"), 1), paste("random", k)))
}
cat("[\n", paste(out, collapse = ",\n"), "\n]\n", sep = "")
