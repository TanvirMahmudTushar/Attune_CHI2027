from attune.cpus import cpu_quota


def test_cpu_quota_reads_cgroup_v2(tmp_path):
    f = tmp_path / "cpu.max"
    f.write_text("200000 100000\n")
    assert cpu_quota(f) == 2
    f.write_text("150000 100000\n")
    assert cpu_quota(f) == 2  # 1.5 CPUs: round, so both cores get used
    f.write_text("50000 100000\n")
    assert cpu_quota(f) == 1  # never fewer than one


def test_cpu_quota_unlimited_or_unknown(tmp_path):
    f = tmp_path / "cpu.max"
    f.write_text("max 100000\n")
    assert cpu_quota(f) is None
    f.write_text("garbage")
    assert cpu_quota(f) is None
    assert cpu_quota(tmp_path / "missing") is None
