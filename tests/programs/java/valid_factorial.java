public class Main {
    /* n! computed by recursion: fact(n) = n * fact(n - 1) */
    static int fact(int n) {
        if (n <= 1) {
            return 1;
        }
        return n * fact(n - 1);
    }

    public static void main(String[] args) {
        for (int i = 1; i <= 6; i++) {
            System.out.println(i + "! = " + fact(i));
        }
    }
}
