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

    public static void begin(Minecraft mc) {
        start = System.nanoTime();
        try {
            ServerData server = mc.getCurrentServer();
            if (server != previous) {
                previous = server;
                target = server != null && server.ip != null && server.ip.toLowerCase(Locale.ROOT)
                    .matches("(sch8402\\.(iptime|duckdns)\\.org|192\\.168\\.0\\.4)(:25565)?");
                java.util.Arrays.fill(second, 0);
            }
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
        } catch (RuntimeException ignored) { dimension="-"; screen="unknown"; }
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
        return "\nCreateDiagnostics2 "+System.currentTimeMillis()+" "+screen+" "+place+" "+max+" "+count+" "+current+"\n";
    }
}
