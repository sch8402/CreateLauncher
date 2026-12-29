package create.diagnostics;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import java.util.Locale;

/** Client-only, no sockets, no disk writes and no per-frame collections. */
public final class FrameHistory {
    private static final long[] second = new long[31];
    private static final int[] peaks = new int[31], slow = new int[31];
    private static long start;
    private static Object lastScreen;
    private static String screen = "unknown";
    private static String dimension = "-";
    private static int x,y,z;
    private static ServerData previous;
    private static boolean target;
    private static final String run = System.getProperty("create.diagnostics.run", "");
    private static long water, lava, flight, shaderChange, sample;
    private static int shader = -1;
    private static Object level;
    private static String scope = "startup";

    private static void clearActivity() {
        water = lava = flight = shaderChange = sample = 0;
        shader = -1;
    }

    // Only retain the last time each state was seen, never a route, names or world data.
    private static int age(long t, long now) {
        if (t == 0 || now < t || now - t > 5_000_000_000L) return -1;
        return (int)((now - t) / 1_000_000L);
    }

    private static void activity(Minecraft mc) {
        if (mc.player.isInWater()) water = start;
        if (mc.player.isInLava()) lava = start;
        if (mc.player.isFallFlying()) flight = start;
        if (sample != 0 && start - sample < 100_000_000L) return;
        sample = start;
        try {
            int next = net.irisshaders.iris.api.v0.IrisApi.getInstance().isShaderPackInUse() ? 1 : 0;
            if (shader >= 0 && next != shader) shaderChange = start;
            shader = next;
        } catch (RuntimeException | LinkageError unobserved) { shader = -1; }
    }

    public static void begin(Minecraft mc) {
        start = System.nanoTime();
        try {
            ServerData server = mc.getCurrentServer();
            if (server != previous) {
                previous = server;
                clearActivity();
                target = server != null && server.ip != null && server.ip.toLowerCase(Locale.ROOT)
                    .matches("(sch8402\\.(iptime|duckdns)\\.org|192\\.168\\.0\\.4)(:25565)?");
                java.util.Arrays.fill(second, 0);
            }
            if (level != mc.level) {
                clearActivity();
                level = mc.level;
            }
            scope = target ? "create" : server != null || mc.level != null ? "other" : "startup";
            Object view = mc.gui == null ? null : mc.gui.screen();
            if (view == null) {
                screen = mc.level == null ? "loading" : "world";
                lastScreen = null;
            } else if (lastScreen != view) {
                lastScreen = view;
                screen = switch(view.getClass().getSimpleName()) {
                    case "ChatScreen" -> "chat";
                    case "InventoryScreen","CreativeModeInventoryScreen" -> "inventory";
                    case "EnchantmentScreen" -> "enchant";
                    case "GuiMap" -> "xaero";
                    case "PauseScreen" -> "pause";
                    case "ContainerScreen","ShulkerBoxScreen","ChestScreen" -> "container";
                    case "CraftingScreen" -> "craft";
                    case "TitleScreen" -> "title";
                    case "OptionsScreen","VideoSettingsScreen" -> "settings";
                    case "GuideScreen" -> "guide";
                    case "DisconnectedScreen" -> "disconnected";
                    default -> "other";
                };
            }
            dimension = "-";
            if (target && mc.player != null && mc.level != null) {
                activity(mc);
                x=mc.player.getBlockX(); y=mc.player.getBlockY(); z=mc.player.getBlockZ();
                var key=mc.level.dimension();
                if (key == net.minecraft.world.level.Level.OVERWORLD) dimension="overworld";
                else if (key == net.minecraft.world.level.Level.NETHER) dimension="nether";
                else if (key == net.minecraft.world.level.Level.END) dimension="end";
                else dimension=switch(key.identifier().toString()) {
                    case "vanillaraid:keep" -> "keep";
                    case "vanillaraid:raid_realm" -> "raid_realm";
                    default -> "-";
                };
            }
        } catch (RuntimeException | LinkageError ignored) { dimension="-"; screen="unknown"; clearActivity(); }
    }

    public static void end() {
        if (start==0) return;
        long now=System.nanoTime();
        long sec=Math.floorDiv(now,1_000_000_000L);
        int idx=Math.floorMod(sec,second.length);
        if (second[idx]!=sec) {second[idx]=sec; peaks[idx]=0; slow[idx]=0;}
        int ms=(int)Math.min(60000,Math.max(0,(now-start)/1_000_000));
        peaks[idx]=Math.max(peaks[idx],ms);
        if(ms>=100) slow[idx]++;
        start=0;
    }

    public static String snapshot() {
        long now=System.nanoTime(), sec=Math.floorDiv(now,1_000_000_000L);
        int current=start==0?0:(int)Math.min(60000,Math.max(0,(now-start)/1_000_000));
        int max=0, count=0;
        for(int i=0;i<second.length;i++) {
            if(second[i]>sec-30 && second[i]<=sec) {
                max=Math.max(max,peaks[i]); count+=slow[i];
            }
        }
        String place=dimension.equals("-") ? "-" : dimension+","+x+","+y+","+z;
        String context = run.matches("[a-f0-9]{32}") ?
            "\nCreateEntry1 "+run+" "+scope+" "+age(water,now)+" "+age(lava,now)+" "+
                age(flight,now)+" "+(age(sample,now)<0 ? -1 : shader)+" "+age(shaderChange,now) : "";
        return context+"\nCreateDiagnostics2 "+System.currentTimeMillis()+" "+screen+" "+place+" "+max+" "+count+" "+current+"\n";
    }
}
