"""Dead Reckoning: a simulated live incident response on an antenna controller.

Nothing here touches the real machine. Every command is parsed and answered from a small in-memory model,
rebuilt from a seed each time: the hiding place, the names and the mechanism change between runs.
"""
import random, re
from . import engine, ui
from .store import today

HELP = """Investigate                                 Act
  hosts                 inventory             systemctl stop <unit>
  ssh <host>            move to a host        systemctl disable <unit>
  flows                 traffic to the PLC    crontab -r -u <user>
  ps                    processes             docker stop <name>
  systemctl list        services              docker rm <name>
  systemctl cat <unit>  unit file             delkey <key comment>
  crontab -l            all users' cron
  docker ps             containers            verify     check if the network is clean
  docker logs <name>    container output      back       abandon the incident
  ls <dir>   cat <file>   journalctl

Tab completes hosts and names you have seen.  map  shows the network,  seen  lists what turned up. Both are free."""
COMMANDS = "hosts ssh flows ps systemctl list status cat stop disable crontab docker logs rm delkey ls journalctl verify help map seen".split()


class Sim:
    def __init__(self, seed):
        r = self.r = random.Random("ir:%s" % seed)
        self.home = "ws-ir"
        self.at = "ws-ir"
        self.lair = r.choice(["ws-ir", "srv-hist", "hmi-ant1"])
        self.mech = r.choice(["service", "service", "cron"])
        self.user = r.choice(["svc_antcal", "svc_backup", "mlopez", "fieldtech"])
        self.unit = r.choice(["netcheckd", "chrony-helper", "sysstat-sync", "dbus-relay"]) + ".service"
        self.script = r.choice(["/usr/local/lib/netcheck/agent.py", "/opt/.cache/fontsync.py", "/var/lib/sysstat/roll.py"])
        self.box = r.choice(["modbus-exporter", "telemetry-proxy", "acu-metrics"])
        self.keyc = "%s@%s" % (self.user, r.choice(["build-7", "laptop", "jump-old"]))
        ip = "10.44.%d." % r.randint(2, 250)
        self.ip = {h: ip + str(n) for h, n in zip(["ws-ir", "srv-hist", "hmi-ant1", "acu-plc1"], r.sample(range(20, 220), 4))}
        self.live = True            # persistence running
        self.boot = True            # persistence survives a reboot
        self.up, self.present = True, True   # container running / exists
        self.key = True
        self.cmds = self.reinf = self.coll = self.timer = 0
        self.broken = set()
        self.az = r.randint(120, 200)

    # ---------------------------------------------------------------- views
    def units(self, h):
        u = {"ssh.service": ("root", "/usr/sbin/sshd -D", "OpenSSH server"), "cron.service": ("root", "/usr/sbin/cron -f", "Regular background jobs"),
             "chrony.service": ("_chrony", "/usr/sbin/chronyd", "NTP client")}
        if h == "acu-plc1":
            u.update({"docker.service": ("root", "/usr/bin/dockerd", "Container engine"), "acu-control.service": ("acu", "/opt/acu/bin/controld", "Antenna control loop")})
        if h == "hmi-ant1":
            u["hmi-web.service"] = ("hmi", "/opt/hmi/server", "Operator interface")
        if h == "srv-hist":
            u["historian.service"] = ("hist", "/opt/historian/bin/hist", "Process historian")
        if h == self.lair and self.mech == "service" and (self.live or self.boot):
            u[self.unit] = (self.user, "/usr/bin/python3 " + self.script, "Network connectivity checks")
        return u

    def files(self, h):
        f = {"/etc/hosts": "\n".join("%s %s" % (v, k) for k, v in self.ip.items()), "/etc/motd": "Authorised use only. This is a simulation."}
        if h == self.lair:
            f[self.script] = ("import subprocess, time\nPLC = '%s'\nwhile True:\n    up = ssh(PLC, 'docker ps -q -f name=%s')\n    if not up:\n        ssh(PLC, 'docker run -d --name %s --net host %s:latest')\n    time.sleep(60)"
                              % (self.ip["acu-plc1"], self.box, self.box, self.box))
        for u, (own, ex, d) in self.units(h).items():
            f["/etc/systemd/system/" + u] = "[Unit]\nDescription=%s\n[Service]\nUser=%s\nExecStart=%s\nRestart=always\n[Install]\nWantedBy=multi-user.target" % (d, own, ex)
        keys = ["ssh-ed25519 AAAAC3Nz...9fQ ops@jump-main"]
        if h == "acu-plc1" and self.key:
            keys.append("ssh-ed25519 AAAAC3Nz...x1T " + self.keyc)
        f["/home/%s/.ssh/authorized_keys" % ("acu" if h == "acu-plc1" else "ops")] = "\n".join(keys)
        return f

    def cron(self, h):
        c = [("root", "17 * * * *", "run-parts /etc/cron.hourly"), ("root", "25 6 * * *", "logrotate /etc/logrotate.conf")]
        if h == self.lair and self.mech == "cron" and self.live:
            c.append((self.user, "* * * * *", "/usr/bin/python3 %s >/dev/null 2>&1" % self.script))
        return c

    def clean(self):
        return not self.live and not self.boot and not self.present and not self.key

    # ---------------------------------------------------------------- commands
    def tick(self):
        self.cmds += 1
        if self.up:
            self.az = (self.az + self.r.choice([-17, -9, 11, 23])) % 360
        if self.live and not self.up:
            self.timer += 1
            if self.timer >= 3:
                self.up = self.present = True
                self.timer = 0
                self.reinf += 1
                return "ALERT  the antenna is moving again. Something redeployed %s." % self.box
        return ""

    def run(self, line):
        """Return output text for one command."""
        a = line.split()
        c, h = a[0].lower(), self.at
        rest = a[1:]
        plc = h == "acu-plc1"
        if c == "hosts":
            role = {"ws-ir": "your response workstation", "srv-hist": "process historian", "hmi-ant1": "operator interface", "acu-plc1": "antenna controller"}
            return "\n".join("%-10s %-15s %s" % (k, v, role[k]) for k, v in self.ip.items())
        if c == "ssh":
            t = rest[-1].split("@")[-1] if rest else ""
            t = next((k for k, v in self.ip.items() if t in (k, v)), None)
            if not t:
                return "ssh: unknown host. Try: hosts"
            self.at = t
            return "Connected to %s." % t
        if c == "flows":
            rows = ["SRC             PROTO   PORT  COUNT  NOTE", "%-15s modbus  502   720    reads every 2 min, few writes" % self.ip["hmi-ant1"]]
            if self.up:
                rows.append("%-15s modbus  502   3914   write_register, random values" % "127.0.0.1")
            if self.live:
                rows.append("%-15s ssh     22    1440   one short session per minute" % self.ip[self.lair])
            return "Traffic to acu-plc1, last 24 h\n" + "\n".join(rows)
        if c == "ps":
            p = ["root       1  /sbin/init"] + ["%-9s %4d  %s" % (o, 300 + 17 * i, e) for i, (u, (o, e, _)) in enumerate(self.units(h).items())
                                                 if u not in self.broken and not (u == self.unit and not self.live)]
            if h == self.lair and self.live and self.mech == "cron":
                p.append("%-9s 8841  /usr/bin/python3 %s" % (self.user, self.script))
            if plc and self.up:
                p.append("root      9120  containerd-shim -> python3 /app/slew.py")
            return "\n".join(p)
        if c == "systemctl":
            op, u = (rest[0].lower() if rest else ""), (rest[-1] if len(rest) > 1 else "")
            us = self.units(h)
            if u and not u.endswith(".service"):
                u += ".service"
            if op.startswith("list"):
                return "\n".join("%-24s %-8s %s" % (k, "failed" if k in self.broken or (k == self.unit and not self.live) else "running", d) for k, (_, _, d) in us.items())
            if op not in ("status", "cat", "stop", "disable"):
                return "usage: systemctl list | cat <unit> | stop <unit> | disable <unit>"
            if u not in us:
                return "Unit %s not found on %s." % (u or "?", h)
            if op == "status":
                return "%s\n  Active: %s   User: %s\n  ExecStart: %s" % (u, "inactive" if u == self.unit and not self.live else "active (running)", us[u][0], us[u][1])
            if op == "cat":
                return self.files(h)["/etc/systemd/system/" + u]
            if u == self.unit:
                if op == "stop":
                    self.live = False
                    return "Stopped %s.%s" % (u, " It is still enabled at boot." if self.boot else "")
                self.boot = False
                return "Disabled %s.%s" % (u, " It is still running." if self.live else " It will not return.")
            if op == "stop":
                self.broken.add(u)
                self.coll += 1
                return "Stopped %s. Operations calls: that was a legitimate service." % u
            return "Disabled %s at next boot. Are you sure that one was hostile?" % u
        if c == "crontab":
            if "-r" in rest:
                who = rest[rest.index("-u") + 1] if "-u" in rest and rest.index("-u") + 1 < len(rest) else ""
                if who == self.user and h == self.lair and self.mech == "cron" and self.live:
                    self.live = self.boot = False
                    return "Removed the crontab of %s." % who
                return "no crontab for '%s' on %s. usage: crontab -r -u <user>" % (who, h) if who != "root" else "Refused: root's crontab runs log rotation."
            return "\n".join("%-11s %-12s %s" % x for x in self.cron(h))
        if c == "docker":
            if not plc:
                return "docker: command not found on %s" % h
            op, n = (rest[0].lower() if rest else ""), (rest[-1] if len(rest) > 1 else "")
            if op == "ps":
                rows = ["NAME              STATUS       IMAGE", "%-17s Up 41 days   acu/ui:2.1" % "acu-ui"]
                if self.present:
                    rows.append("%-17s %-12s %s:latest" % (self.box, "Up 6 hours" if self.up else "Exited", self.box))
                return "\n".join(rows)
            if op not in ("logs", "inspect", "stop", "rm", "kill"):
                return "usage: docker ps | logs <name> | stop <name> | rm <name>"
            if n == "acu-ui":
                if op in ("logs", "inspect"):
                    return "GET /status 200\nGET /status 200"
                self.coll += 1
                return "Stopped acu-ui. Operators just lost their display."
            if n != self.box or not self.present:
                return "No such container: %s" % (n or "?")
            if op in ("logs", "inspect"):
                return "slew.py: write_register(101, %d)\nslew.py: write_register(102, %d)\nslew.py: sleeping %ds" % (self.r.randint(0, 359), self.r.randint(0, 90), self.r.randint(5, 40))
            if op in ("stop", "kill"):
                self.up, self.timer = False, 0
                return "%s stopped." % n
            if self.up:
                return "Error: container is running. Stop it first."
            self.present = False
            return "%s removed." % n
        if c == "delkey":
            k = rest[-1] if rest else ""
            if not plc:
                return "No matching key on %s." % h
            if k == self.keyc and self.key:
                self.key = False
                return "Removed the key %s from acu-plc1." % k
            return "That is the operations jump key. Removing it would lock everyone out." if k.startswith("ops@") else "No matching key. usage: delkey <comment at the end of the key line>"
        if c == "ls":
            d = (rest[-1] if rest and not rest[-1].startswith("-") else "/").rstrip("/") + "/"
            kids = sorted({p[len(d):].split("/")[0] + ("/" if "/" in p[len(d):] else "") for p in self.files(h) if p.startswith(d)})
            return "  ".join(kids) or "ls: nothing there"
        if c == "cat":
            return self.files(h).get(rest[-1] if rest else "", "cat: no such file")
        if c == "journalctl":
            j = ["06:00:01 cron[412]: (root) CMD (run-parts)", "06:12:44 sshd[771]: Accepted publickey for ops from jump-main"]
            if plc:
                j.append("06:13:00 sshd[790]: Accepted publickey for acu from %s, key comment %s" % (self.ip[self.lair], self.keyc))
                if self.present:
                    j.append("06:13:01 dockerd: container start name=%s" % self.box)
            elif h == self.lair:
                j.append("06:13:00 %s: session opened to %s" % (self.user, self.ip["acu-plc1"]))
            return "\n".join(j)
        return "%s: command not found. Type help." % c


def dish(az, bad):
    """A tiny antenna that points where the controller says."""
    left = az % 180 < 90
    art = ["    \\__      " if left else "      __/    ", "    \\  \\__  " if left else "   __/  /   ", "     \\__/|  " if left else "   |\\__/    ", "       |     ", "    ___|___  "]
    for i, ln in enumerate(art):
        note = ["", "  ANT-1", "  azimuth %03d" % az, "  UNCOMMANDED MOTION" if bad else "  holding on target", ""][i]
        ui.out("   " + ui.style(ln, "cyn") + ui.style(note, "red" if bad else "grn", "b"))


def names(text):
    """Things worth completing in one screen of output: units, paths, containers, accounts and addresses."""
    return re.findall(r"/[\w./-]*[\w-]|[\w-]+\.service|[\w.-]+@[\w.-]+|\b\d+\.\d+\.\d+\.\d+\b|\b[a-z]+(?:[-_][a-z0-9]+)+\b", text)


def draw_map(s, been):
    role = {"ws-ir": "your workstation", "srv-hist": "process historian", "hmi-ant1": "operator interface", "acu-plc1": "antenna controller"}
    ui.out()
    for i, (h, ip) in enumerate(s.ip.items()):
        ui.out("  %s %s %s %s" % (ui.style("●" if h == s.at else "○", "grn" if h == s.at else "gry"), ui.style(h.ljust(10), "wht" if h in been else "gry", "b"), ip.ljust(15),
                                          ui.style(role[h] + (", you are here" if h == s.at else ", visited" if h in been else ""), "grn" if h == s.at else "gry")))


def respond(s, been, seen):
    """Take commands until the network is clean."""
    while True:
        line = ui.ask("%s $" % s.at)
        if not line:
            continue
        low = line.lower()
        if low == "help":
            for ln in HELP.split("\n"):
                ui.out(ui.style("  " + ln, "gry"))
            continue
        if low == "map":
            draw_map(s, been)
            continue
        if low == "seen":
            ui.say("  ".join(seen), "cyn")
            continue
        if low == "verify":
            left = []
            if s.up or s.present:
                left.append("a hostile container still exists on the controller")
            if s.live:
                left.append("something is still ready to redeploy it")
            elif s.boot:
                left.append("the persistence is stopped but would return at boot")
            if s.key:
                left.append("the intruder can still log in to the controller")
            if not left:
                return
            s.cmds += 3
            ui.flash("NOT CLEAN", n=2)
            for x in left:
                ui.say("- " + x, "red")
            continue
        text = s.run(line)
        for ln in text.split("\n"):
            ui.out("  " + ln)
        been.add(s.at)
        seen += [n for n in dict.fromkeys(names(text)) if n not in seen]
        alert = s.tick()
        if alert:
            ui.flash("REINFECTED")
            ui.say(alert, "red", "b")
            dish(s.az, True)


def play(store, seed=None):
    seed = seed or "%08x" % random.SystemRandom().getrandbits(32)
    s = Sim(seed)
    ui.out()
    ui.box("DEAD RECKONING  |  live incident  |  seed " + seed,
           ui.wrap("ANT-1 is slewing by itself and a satellite pass starts soon. Restore control and keep it. You are on ws-ir. Every command costs time. "
                   "Killing what you see first may not be enough: find what brings it back.", ui.width() - 4))
    dish(s.az, True)
    been, seen = {s.at}, list(s.ip)
    draw_map(s, been)
    ui.out(ui.style("  help for commands, verify when you think it is clean", "gry"))
    with ui.completing(lambda: COMMANDS + seen, "ir", " "):
        respond(s, been, seen)
    if ui.ANIM:
        ui.spinner("waiting out the redeploy timer", 1.5)
    dish(180, False)
    raw = max(40, 160 - 25 * s.reinf - 25 * s.coll - max(0, s.cmds - 24) * 2)
    ui.box("CONTROL RESTORED", ["Commands: %d    Reinfections: %d    Legitimate services hit: %d" % (s.cmds, s.reinf, s.coll),
                                "Hiding place: %s, %s, run by %s" % (s.lair, s.unit if s.mech == "service" else "a cron job", s.user)], "grn")
    if s.lair == "ws-ir":
        ui.say("It was on your own workstation. The defender's systems are always in scope.", "cyn")
    if s.reinf:
        ui.say("Order matters: disable the persistence, then remove the payload, then the access.", "cyn")
    first = store.d["daily"].get("ir") != today()
    store.d["daily"]["ir"] = today()
    engine.gain(store, raw if first else raw // 4, ["hunt"], "Dead Reckoning")
    if not first:
        ui.say("Later wins on the same day earn a quarter of the XP.", "gry")
    if not s.reinf:
        engine.unlock(store, "clean_evict")
    return s
